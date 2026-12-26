export interface Post {
  title: string;
  date: string;
  url: string;
  file: string;
}

export const POSTS: Post[] = [
  {
    date: "2026-10-24",
    title: "How Spotify and Netflix Actually Decide What You See Next",
    url: "https://gunjanjain30.substack.com/p/how-spotify-and-netflix-actually",
    file: "2026-10-24-how-spotify-and-netflix-actually.md",
  },
  {
    date: "2026-09-23",
    title: "How Spotify Knows Which Songs Sound Similar",
    url: "https://gunjanjain30.substack.com/p/how-spotify-knows-which-songs-sound",
    file: "2026-09-23-how-spotify-knows-which-songs-sound.md",
  },
  {
    date: "2026-09-01",
    title: "From AI that responds to AI that acts.",
    url: "https://gunjanjain30.substack.com/p/from-ai-that-responds-to-ai-that",
    file: "2026-09-01-from-ai-that-responds-to-ai-that.md",
  },
  {
    date: "2026-04-25",
    title: "Why 90% of AI Models Fail: The Hidden Power of Data Preprocessing",
    url: "https://gunjanjain30.substack.com/p/why-90-of-ai-models-fail-the-hidden",
    file: "2026-04-25-why-90-of-ai-models-fail-the-hidden.md",
  },
  {
    date: "2026-04-21",
    title: "AI Can Find 20-Year-Old Bugs… But It's Not What You Think",
    url: "https://gunjanjain30.substack.com/p/ai-can-find-20-year-old-bugs-but",
    file: "2026-04-21-ai-can-find-20-year-old-bugs-but.md",
  },
  {
    date: "2026-04-17",
    title: "AI vs AGI — And What It Means for Your Future as a Developer",
    url: "https://gunjanjain30.substack.com/p/ai-vs-agi-and-what-it-means-for-your",
    file: "2026-04-17-ai-vs-agi-and-what-it-means-for-your.md",
  },
];

export function postFor(source: string, title?: string): Post | undefined {
  const bySource = POSTS.find((post) => post.file === source);
  if (bySource) return bySource;
  if (!title) return undefined;
  const normalised = title.trim().toLowerCase();
  return POSTS.find((post) => post.title.trim().toLowerCase() === normalised);
}
