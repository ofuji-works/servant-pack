import { TabsList, TabsTrigger } from "@sun-asterisk/nova";

export type IconTab<T extends string> = {
  value: T;
  label: string;
  iconOn: string;
  iconOff: string;
};

type Props<T extends string> = {
  label: string;
  tabs: IconTab<T>[];
  value: T;
};

/** The switch at the top of a left column. Belongs in a `Tabs`. */
export function IconTabsList<T extends string>({
  label,
  tabs,
  value: current,
}: Props<T>) {
  return (
    <TabsList className="library-toggle" aria-label={label}>
      {tabs.map(({ value, label, iconOn, iconOff }) => (
        <TabsTrigger
          key={value}
          value={value}
          className="library-toggle-item"
          aria-label={label}
          title={label}
        >
          <img src={value === current ? iconOn : iconOff} alt="" />
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
