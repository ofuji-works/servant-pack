import { ThemeProvider } from "@sun-asterisk/nova";
import { AppShell } from "./components/shell/AppShell";
import { ToastProvider } from "./context/ToastContext";

function App() {
  return (
    <ThemeProvider mode="dark" storage={null}>
      <ToastProvider>
        <AppShell />
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
