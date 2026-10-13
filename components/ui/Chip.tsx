import { Icon, type IconName } from "./Icon";

type ChipProps = {
  icon?: IconName;
  children: React.ReactNode;
};

export function Chip({ icon, children }: ChipProps) {
  return (
    <span className="chip">
      {icon && <Icon name={icon} size={16} />}
      {children}
    </span>
  );
}
