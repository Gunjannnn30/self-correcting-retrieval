export interface Post {
  title: string;
  date: string;
  url: string;
  file: string;
}

export const SUBSTACK_HOME = "https://gunjanjain30.substack.com";

export const POSTS: Post[] = [
  {
    title: "How Spotify and Netflix Actually Decide What You See Next",
    date: "2026-10-24",
    url: "https://gunjanjain30.substack.com/p/how-spotify-and-netflix-actually",
    file: "2026-10-24-how-spotify-and-netflix-actually.md",
  },
  {
    title: "How Spotify Knows Which Songs Sound Similar",
    date: "2026-09-23",
    url: "https://gunjanjain30.substack.com/p/how-spotify-knows-which-songs-sound",
    file: "2026-09-23-how-spotify-knows-which-songs-sound.md",
  },
  {
    title: "From AI that responds to AI that acts.",
    date: "2026-09-01",
    url: "https://gunjanjain30.substack.com/p/from-ai-that-responds-to-ai-that",
    file: "2026-09-01-from-ai-that-responds-to-ai-that.md",
  },
  {
    title: "Why 90% of AI Models Fail: The Hidden Power of Data Preprocessing",
    date: "2026-04-25",
    url: "https://gunjanjain30.substack.com/p/why-90-of-ai-models-fail-the-hidden",
    file: "2026-04-25-why-90-of-ai-models-fail-the-hidden.md",
  },
  {
    title: "AI Can Find 20-Year-Old Bugs… But It's Not What You Think",
    date: "2026-04-21",
    url: "https://gunjanjain30.substack.com/p/ai-can-find-20-year-old-bugs-but",
    file: "2026-04-21-ai-can-find-20-year-old-bugs-but.md",
  },
  {
    title: "AI vs AGI — And What It Means for Your Future as a Developer",
    date: "2026-04-17",
    url: "https://gunjanjain30.substack.com/p/ai-vs-agi-and-what-it-means-for-your",
    file: "2026-04-17-ai-vs-agi-and-what-it-means-for-your.md",
  },
];

export function postFor(source?: string | null, title?: string | null): Post | undefined {
  if (source) {
    const byFile = POSTS.find((p) => p.file === source);
    if (byFile) return byFile;
    const stem = source.replace(/\.md$/, "");
    const byStem = POSTS.find((p) => p.file.replace(/\.md$/, "") === stem);
    if (byStem) return byStem;
  }
  if (title) {
    const t = title.trim().toLowerCase();
    return POSTS.find((p) => p.title.trim().toLowerCase() === t);
  }
  return undefined;
}
