//! Reads along with the notifications that other apps show on the desktop.
//!
//! Only Linux has a way that works without a permission of the system: there
//! they are messages on the session bus of the user.

use std::collections::VecDeque;
use std::sync::Mutex;

const MAX_APPS: usize = 12;

#[derive(Clone, Debug, PartialEq)]
pub struct Notification {
    pub app: String,
    pub title: String,
    pub body: String,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    /// Not on this system.
    #[default]
    Unsupported,
    Listening,
    Failed,
}

/// What the UI tells about the listening. It is never stored.
#[derive(Clone, Debug, Default, serde::Serialize)]
pub struct Listener {
    pub status: Status,
    /// The apps that showed something since the start, latest first.
    pub apps: VecDeque<String>,
}

impl Listener {
    pub fn saw(&mut self, app: &str) {
        if app.is_empty() {
            return;
        }
        self.apps.retain(|other| other != app);
        self.apps.push_front(app.to_string());
        self.apps.truncate(MAX_APPS);
    }
}

#[derive(Default)]
pub struct ListenerState(pub Mutex<Listener>);

#[cfg(target_os = "linux")]
pub use linux::listen;

#[cfg(target_os = "linux")]
mod linux {
    use std::collections::HashMap;
    use std::time::{Duration, Instant};

    use zbus::blocking::{fdo::MonitoringProxy, Connection, MessageIterator};
    use zbus::zvariant::{OwnedValue, Value};
    use zbus::{MatchRule, Message};

    use super::Notification;

    // GNOME passes a notification on to its shell, which shows up as another one.
    const ECHO: Duration = Duration::from_secs(2);

    const MAX_CHARS: usize = 4000;

    type NotifyBody = (
        String,
        u32,
        String,
        String,
        String,
        Vec<String>,
        HashMap<String, OwnedValue>,
        i32,
    );

    /// Calls `on_notification` for each one until the session bus goes away.
    /// `on_ready` tells that it has begun.
    pub fn listen(
        on_ready: impl FnOnce(),
        mut on_notification: impl FnMut(Notification),
    ) -> zbus::Result<()> {
        let rule = |interface, member| -> zbus::Result<MatchRule<'static>> {
            Ok(MatchRule::builder()
                .msg_type(zbus::message::Type::MethodCall)
                .interface(interface)?
                .member(member)?
                .build())
        };
        let rules = [
            rule("org.freedesktop.Notifications", "Notify")?,
            // What GTK apps use on GNOME, and the portal for sandboxed apps.
            rule("org.gtk.Notifications", "AddNotification")?,
        ];
        let connection = Connection::session()?;
        let messages = MessageIterator::from(&connection);
        MonitoringProxy::new(&connection)?.become_monitor(&rules, 0)?;
        on_ready();

        let mut last: Option<(Notification, Instant)> = None;
        for message in messages {
            let Some(notification) = read(&message?) else {
                continue;
            };
            let is_echo = last
                .as_ref()
                .is_some_and(|(other, at)| *other == notification && at.elapsed() < ECHO);
            if !is_echo {
                on_notification(notification.clone());
            }
            last = Some((notification, Instant::now()));
        }
        Ok(())
    }

    fn read(message: &Message) -> Option<Notification> {
        let header = message.header();
        let body = message.body();
        let (app, title, body) = match header.member()?.as_str() {
            "Notify" => {
                let (app, _, _, title, text, _, hints, _): NotifyBody = body.deserialize().ok()?;
                let app = if app.is_empty() {
                    text_of(&hints, "desktop-entry")
                } else {
                    app
                };
                (app, title, plain_text(&text))
            }
            "AddNotification" => {
                let (app, _, content): (String, String, HashMap<String, OwnedValue>) =
                    body.deserialize().ok()?;
                (app, text_of(&content, "title"), text_of(&content, "body"))
            }
            _ => return None,
        };
        let limit = |text: String| text.trim().chars().take(MAX_CHARS).collect::<String>();
        let notification = Notification {
            app: limit(app),
            title: limit(title),
            body: limit(body),
        };
        // Some apps only show a picture or play a sound.
        let is_empty = notification.title.is_empty() && notification.body.is_empty();
        (!is_empty).then_some(notification)
    }

    fn text_of(values: &HashMap<String, OwnedValue>, key: &str) -> String {
        match values.get(key).map(|value| &**value) {
            Some(Value::Str(text)) => text.to_string(),
            _ => String::new(),
        }
    }

    /// Takes the markup out that the body of a notification may have. Anything
    /// else in angle brackets is a text of an app that does not escape it.
    fn plain_text(markup: &str) -> String {
        let mut text = String::new();
        let mut rest = markup;
        while let Some(start) = rest.find('<') {
            text.push_str(&rest[..start]);
            rest = &rest[start..];
            let tag = rest.find('>').map(|end| &rest[1..end]).filter(|tag| {
                let name: String = tag
                    .trim_start_matches('/')
                    .chars()
                    .take_while(char::is_ascii_alphanumeric)
                    .collect();
                ["b", "i", "u", "a", "img", "br"].contains(&name.to_lowercase().as_str())
            });
            match tag {
                Some(tag) => rest = &rest[tag.len() + 2..],
                None => {
                    text.push('<');
                    rest = &rest[1..];
                }
            }
        }
        text.push_str(rest);
        [
            ("&lt;", "<"),
            ("&gt;", ">"),
            ("&quot;", "\""),
            ("&apos;", "'"),
            ("&#39;", "'"),
            // Last, so that nothing is unescaped twice.
            ("&amp;", "&"),
        ]
        .iter()
        .fold(text, |text, (from, to)| text.replace(from, to))
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn takes_the_markup_out_of_a_body() {
            for (markup, text) in [
                (
                    "<a href=\"https://a.example/\">a.example</a>\n\nhi",
                    "a.example\n\nhi",
                ),
                (
                    "<b>1 &lt; 2</b> &amp;lt; <img src='x'/>&quot;",
                    "1 < 2 &lt; \"",
                ),
                ("a < b > c <foo> <日本", "a < b > c <foo> <日本"),
            ] {
                assert_eq!(plain_text(markup), text);
            }
        }

        #[test]
        fn reads_both_kinds_of_messages() {
            let hints = HashMap::from([("desktop-entry", Value::from("org.example.App"))]);
            let notify = Message::method_call("/org/freedesktop/Notifications", "Notify")
                .unwrap()
                .build(&(
                    "",
                    0u32,
                    "",
                    "title",
                    "<i>body</i>",
                    Vec::<String>::new(),
                    hints,
                    -1,
                ))
                .unwrap();
            let content = HashMap::from([
                ("title", Value::from("title")),
                ("body", Value::from("<i>body</i>")),
            ]);
            let gtk = Message::method_call("/org/gtk/Notifications", "AddNotification")
                .unwrap()
                .build(&("org.example.App", "1", content))
                .unwrap();

            let expected = |body: &str| Notification {
                app: "org.example.App".to_string(),
                title: "title".to_string(),
                body: body.to_string(),
            };
            assert_eq!(read(&notify), Some(expected("body")));
            // Its body has no markup.
            assert_eq!(read(&gtk), Some(expected("<i>body</i>")));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remembers_the_latest_apps_once() {
        let mut listener = Listener::default();
        for app in ["a", "b", "", "a"] {
            listener.saw(app);
        }
        assert_eq!(listener.apps, ["a", "b"]);
        (0..20).for_each(|n| listener.saw(&n.to_string()));
        assert_eq!(listener.apps.len(), MAX_APPS);
    }
}
