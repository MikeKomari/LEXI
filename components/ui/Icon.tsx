import {
  Archive,
  ArchiveRestore,
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  ChevronRight,
  CircleHelp,
  Download,
  FolderOpen,
  Inbox,
  LayoutDashboard,
  Link2,
  Lock,
  Moon,
  Plus,
  RefreshCw,
  Search,
  SquarePen,
  Sun,
  Upload,
  User,
  Volume2,
  X,
  createLucideIcon,
  type LucideIcon,
} from "lucide-react";

/*
 * The LEXI mark: three strokes after 三, "three", for the three languages
 * that share one lexicon. Each stroke rises slightly, as brush strokes do,
 * and the middle one is the shortest.
 */
const LexiMark = createLucideIcon("lexi-mark", [
  ["path", { d: "M6 7.5 16.5 5", key: "top" }],
  ["path", { d: "M8.5 13 14.5 11.75", key: "middle" }],
  ["path", { d: "M2.5 20 21.5 16.5", key: "bottom" }],
]);

const GLYPHS = {
  dashboard: LayoutDashboard,
  inbox: Inbox,
  edit: SquarePen,
  archive: Archive,
  restore: ArchiveRestore,
  enrich: ClipboardPaste,
  vocabulary: BookOpen,
  relationships: Link2,
  review: RefreshCw,
  lists: FolderOpen,
  transfer: ArrowDownUp,
  sun: Sun,
  moon: Moon,
  plus: Plus,
  search: Search,
  calendar: CalendarDays,
  check: Check,
  lock: Lock,
  "chevron-right": ChevronRight,
  "chevron-down": ChevronDown,
  "chevron-up": ChevronUp,
  "arrow-right": ArrowRight,
  "arrow-up-right": ArrowUpRight,
  logo: LexiMark,
  close: X,
  user: User,
  help: CircleHelp,
  download: Download,
  upload: Upload,
  volume: Volume2,
} as const satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof GLYPHS;

export type IconSize = 16 | 20 | 24;

type IconProps = {
  name: IconName;
  size?: IconSize;
  weight?: "regular" | "semibold";
  className?: string;
};

export function Icon({ name, size = 20, weight = "regular", className }: IconProps) {
  const Glyph = GLYPHS[name];
  return (
    <Glyph
      size={size}
      strokeWidth={weight === "semibold" ? 2 : 1.5}
      className={className}
      aria-hidden="true"
    />
  );
}
