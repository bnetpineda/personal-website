/** A picture on the TV's About channel. Clips show their poster until they play. */
export interface AboutSlide {
  id: string;
  title: string;
  /** Wraps on narrow phones; `\u00a0` and `\u2060` keep the words either side of them on one line. */
  detail: string;
  image: string;
  alt: string;
  width: number;
  height: number;
  /** A silent, looping clip; `image` is its poster frame. */
  video?: string;
  /** What the portrait frame keeps when it crops: the top or the centre (default). */
  focus?: "top";
}

export const ABOUT_SLIDES: readonly AboutSlide[] = [
  {
    id: "marathon",
    title: "Longest build",
    detail: "42.01\u00a0km in 5h\u00a042m",
    image: "/about-me/Full-Marathon.webp",
    alt: "Mark finishing a full marathon",
    width: 1366,
    height: 2048,
    focus: "top",
  },
  {
    id: "before",
    title: "Legacy version",
    detail: "2022, pre-\u2060refactor",
    image: "/about-me/myoldself-fullbody.webp",
    alt: "Mark in 2022, before",
    width: 296,
    height: 621,
    focus: "top",
  },
  {
    id: "lifting",
    title: "Heavy lifting",
    detail: "Lighter than node_modules",
    image: "/about-me/myweightlifting-poster.webp",
    video: "/about-me/myweightlifting-540.webm",
    alt: "Mark weightlifting in the gym",
    width: 540,
    height: 960,
    focus: "top",
  },
  {
    id: "valorant",
    title: "Clutch moments",
    detail: "Technically not\u00a0AFK",
    image: "/about-me/valorant-highlight-poster.webp",
    video: "/about-me/valorant-highlight.webm",
    alt: "Valorant gameplay highlights",
    width: 640,
    height: 480,
  },
  {
    id: "cat",
    title: "Chief Morale Officer",
    detail: "Sits on every PR",
    image: "/about-me/mycat.webp",
    alt: "Mark's cat",
    width: 1536,
    height: 2048,
  },
];
