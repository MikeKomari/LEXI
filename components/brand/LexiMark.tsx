/*
 * The LEXI mark: the 宀 roof of 字 ("character") sheltering a Nanashi gold sparkle,
 * a home for the words you keep. The roof and the star are cut out of the indigo
 * tile, so the roof always shows what is behind the mark. Master artwork and usage
 * rules live in brand/ (see brand/GUIDELINES.md); the colours come from the
 * --color-logo-* tokens, which add a violet keyline in dark mode.
 */

const FULL = {
  tile: "M20 61.54A41.54 41.54 0 0 1 61.54 20L194.46 20A41.54 41.54 0 0 1 236 61.54L236 194.46A41.54 41.54 0 0 1 194.46 236L61.54 236A41.54 41.54 0 0 1 20 194.46ZM62.58 116.58L79.19 107.23L79.19 86.46L176.81 86.46L176.81 115.54L192.38 101L192.38 69.85L63.62 69.85ZM115.49 52.13A6.23 6.23 0 0 0 119.21 60.11L128.97 63.66A6.23 6.23 0 0 0 136.96 59.94L140.51 50.18A6.23 6.23 0 0 0 136.79 42.2L127.03 38.64A6.23 6.23 0 0 0 119.04 42.37ZM128 109.31C125.2 148.56 111.18 162.58 71.92 165.38C111.18 168.19 125.2 182.21 128 221.46C130.8 182.21 144.82 168.19 184.08 165.38C144.82 162.58 130.8 148.56 128 109.31Z",
  star: "M128 108.27C130.86 148.25 145.13 162.53 185.12 165.38C145.13 168.24 130.86 182.52 128 222.5C125.14 182.52 110.87 168.24 70.88 165.38C110.87 162.53 125.14 148.25 128 108.27Z",
};

// Below 40 px the small-size cut takes over: no dot, a thicker roof, a bigger sparkle.
const SMALL = {
  tile: "M20 61.54A41.54 41.54 0 0 1 61.54 20L194.46 20A41.54 41.54 0 0 1 236 61.54L236 194.46A41.54 41.54 0 0 1 194.46 236L61.54 236A41.54 41.54 0 0 1 20 194.46ZM63.62 113.46L86.46 113.46L86.46 92.69L169.54 92.69L169.54 113.46L192.38 113.46L192.38 67.77L63.62 67.77ZM128 107.23C125.09 147.94 110.55 162.48 69.85 165.38C110.55 168.29 125.09 182.83 128 223.54C130.91 182.83 145.45 168.29 186.15 165.38C145.45 162.48 130.91 147.94 128 107.23Z",
  star: "M128 106.19C130.96 147.63 145.76 162.43 187.19 165.38C145.76 168.34 130.96 183.14 128 224.58C125.04 183.14 110.24 168.34 68.81 165.38C110.24 162.43 125.04 147.63 128 106.19Z",
};

const KEYLINE = "M14.81 61.54A46.73 46.73 0 0 1 61.54 14.81L194.46 14.81A46.73 46.73 0 0 1 241.19 61.54L241.19 194.46A46.73 46.73 0 0 1 194.46 241.19L61.54 241.19A46.73 46.73 0 0 1 14.81 194.46ZM20 194.46A41.54 41.54 0 0 0 61.54 236L194.46 236A41.54 41.54 0 0 0 236 194.46L236 61.54A41.54 41.54 0 0 0 194.46 20L61.54 20A41.54 41.54 0 0 0 20 61.54Z";

type LexiMarkProps = {
  size?: number;
  className?: string;
};

export function LexiMark({ size = 36, className }: LexiMarkProps) {
  const art = size < 40 ? SMALL : FULL;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d={KEYLINE} fill="var(--color-logo-keyline)" />
      <path d={art.tile} fill="var(--color-logo-mark)" />
      <path d={art.star} fill="var(--color-logo-star)" />
    </svg>
  );
}
