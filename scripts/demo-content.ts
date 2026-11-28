// File: scripts/demo-content.ts
// ============================================================
// Notesby — Demo Content (100% fictional)
// Sample publication used for documentation screenshots and local
// demos. Contains no real people, emails, or domains (example.com only).
// ============================================================

export interface DemoNote {
  title: string;
  subtitle?: string;
  category: 'Essays' | 'Op-Eds' | 'Field Notes';
  tags: string[];
  excerpt: string;
  content: string;
  /** Days before "now" the note was published. Omit for an unpublished draft. */
  publishedDaysAgo?: number;
  /** A published note with newer, unpublished edits (shows the "unpublished changes" state). */
  hasUnpublishedChanges?: boolean;
}

export const DEMO_ADMIN = {
  name: 'Jane Doe',
  email: 'demo@example.com',
  // 12+ characters (platform minimum). Public on purpose: this is demo data only.
  password: 'demo-password-123',
};

export const DEMO_SETTINGS = {
  siteTitle: 'The Quiet Desk',
  authorName: 'Jane Doe',
  authorBio:
    'Writer and researcher exploring slow technology, reading habits, and the craft of paying attention.',
  domain: 'https://example.com',
  description: 'Essays, op-eds, and field notes on slow technology and deliberate attention.',
  contactEmail: 'hello@example.com',
  legalEntityName: 'The Quiet Desk',
  subscriptionEnabled: true,
  subscriptionPopupEnabled: true,
};

export const DEMO_SUBSCRIBERS: { email: string; source: 'section' | 'popup'; daysAgo: number }[] = [
  { email: 'ada.reader@example.com', source: 'section', daysAgo: 41 },
  { email: 'ben.marlowe@example.com', source: 'popup', daysAgo: 38 },
  { email: 'carla.okafor@example.com', source: 'section', daysAgo: 33 },
  { email: 'dev.patel@example.com', source: 'section', daysAgo: 30 },
  { email: 'elena.ruiz@example.com', source: 'popup', daysAgo: 27 },
  { email: 'farid.haddad@example.com', source: 'section', daysAgo: 24 },
  { email: 'grace.liu@example.com', source: 'popup', daysAgo: 21 },
  { email: 'hugo.larsen@example.com', source: 'section', daysAgo: 18 },
  { email: 'ines.moreau@example.com', source: 'section', daysAgo: 14 },
  { email: 'jonas.weber@example.com', source: 'popup', daysAgo: 11 },
  { email: 'kemi.adeyemi@example.com', source: 'section', daysAgo: 8 },
  { email: 'leo.tanaka@example.com', source: 'popup', daysAgo: 5 },
  { email: 'maya.singh@example.com', source: 'section', daysAgo: 3 },
  { email: 'noah.evans@example.com', source: 'section', daysAgo: 1 },
];

export const DEMO_NOTES: DemoNote[] = [
  {
    title: 'The Case for Slower Software',
    subtitle: 'Why the tools we love most are the ones that refuse to hurry us.',
    category: 'Essays',
    tags: ['software', 'attention', 'craft'],
    excerpt:
      'Fast software optimises for the next tap. Slow software optimises for the next decade. A short defence of the second kind.',
    publishedDaysAgo: 2,
    content: `Most software is built to be *fast*: fast to load, fast to update, fast to pull you back. Speed is easy to measure, so it becomes the thing we chase. But speed is a property of the machine. **Pace** is a property of the person using it, and the two are rarely the same.

## The tyranny of the notification

Every ping assumes your attention is a public good. A notification is a small request that costs the sender nothing and costs you a context switch. Multiply that by a hundred a day and you have not saved time; you have rented it back from yourself at a premium.

## What slow software looks like

Slow software is not sluggish software. It is software with a *considered tempo*:

- It lets you finish a thought before it asks for another.
- It keeps your work where you left it, without a ritual of sync and recovery.
- It makes the quiet path the default path.

> A tool is slow when it gives you back more time than it takes.

## Durability is a feature

A note you wrote ten years ago should open today. That sounds obvious until you count the formats and platforms that have vanished. Plain text, open standards, and boring databases are not exciting, and that is precisely why they last.

## A practical test

Before adopting a tool, ask three questions:

1. Can I leave, taking everything with me?
2. Will it still work if the company disappears?
3. Does it respect the pace I choose?

If the answer to all three is yes, you have found something worth building a practice on. If not, you are renting someone else's rhythm.

## Where this leaves us

We do not need less software; we need software with better manners. The best tools disappear into the work, and the work, in turn, deserves a little patience.`,
  },
  {
    title: 'Notes on Reading Without a Screen',
    subtitle: 'A month of paper, and what it changed about how I remember.',
    category: 'Essays',
    tags: ['reading', 'memory', 'habits'],
    excerpt:
      'I swapped a month of screen reading for paper. The surprise was not focus. It was how much more I could recall.',
    publishedDaysAgo: 9,
    content: `For one month I read only on paper. No tablet, no phone, no articles saved for later. I expected to feel more focused. I did, a little. What I did not expect was how much more I could *remember*.

## The experiment

The rules were simple. Books, printed essays, and a pencil. If something online deserved attention, I printed it or let it go. By the second week the "let it go" category was surprisingly large.

## What I noticed

### Place becomes memory

A paragraph on the left page, near the top, with a coffee ring beside it: that is a location, and locations are sticky. On a screen, text has no address. It scrolls past and is gone.

### Boredom returned

Paper does not offer an escape hatch. When a chapter dragged, I had to sit in the drag. Oddly, that is when the best ideas arrived.

### Notes got shorter

With a pencil I wrote fewer, sharper margin notes. I stopped highlighting everything and started *choosing*.

## What I kept

I have not abandoned screens, and I do not think you should. But I now read anything I want to *keep* on paper first. Screens are for finding; paper is for knowing.

## A small invitation

Try one week. Pick a single book. Leave the phone in another room and see what your mind does with the silence.`,
  },
  {
    title: 'What a Small Publication Owes Its Readers',
    subtitle: 'Notes toward a code of conduct for independent writers.',
    category: 'Op-Eds',
    tags: ['publishing', 'ethics', 'independence'],
    excerpt:
      'Independence is not just freedom from editors. It is a set of promises to the people who choose to read you.',
    publishedDaysAgo: 16,
    content: `Independent publishing is often framed as freedom: no editors, no algorithms, no gatekeepers. That is true, and it is also incomplete. Freedom from institutions is not freedom from obligations.

## Four promises

**1. Say what you know, and how you know it.** Cite sources. Mark speculation as speculation. Readers forgive uncertainty; they do not forgive bluffing.

**2. Correct in public.** When you are wrong, fix the text and say what changed. A visible correction is a deposit in the trust account.

**3. Respect their attention.** No dark patterns, no manufactured urgency, no five-paragraph preamble before the point.

**4. Keep their data yours to protect.** If someone gives you an email address, you are holding something fragile. Collect the minimum, and never sell it.

## The objection

"None of this scales." Perhaps not, and it does not need to. A small publication wins by being *trustworthy at human size*.

## The standard

Imagine your most skeptical reader looking over your shoulder as you publish. Would they nod, or wince? Write for the nod.`,
  },
  {
    title: 'Against the Infinite Feed',
    category: 'Op-Eds',
    tags: ['media', 'design', 'attention'],
    excerpt:
      'A feed with no bottom is a design decision, and it is time we stopped treating it as an inevitability.',
    publishedDaysAgo: 24,
    content: `The infinite scroll was invented, then deployed, then defended as natural. It is none of those last things. It is a **choice** made by people who profit when you do not stop.

## Stopping cues matter

Books have chapters. Newspapers have a last page. Meals end. These edges are not limitations; they are kindnesses. They tell your body that it is allowed to be finished.

## A modest proposal

Give every feed a bottom. Show a clear "you are caught up" state. Let people leave without feeling they have missed something.

Software that can be finished is software that can be trusted.`,
  },
  {
    title: 'Field Note: The Index Card Habit',
    category: 'Field Notes',
    tags: ['notes', 'workflow'],
    excerpt: 'One idea per card, a pencil, and the surprising relief of a small canvas.',
    publishedDaysAgo: 4,
    content: `Three weeks ago I started carrying index cards. One idea per card, written in pencil, filed by nothing in particular.

What changed is not the cards; it is the *size* of the thought. A card forces a single claim. If it will not fit, it is two ideas, and I should split it.

At the end of each day I lay the cards on the table and move them around. Patterns appear that never surfaced in a linear document. Two cards written a week apart suddenly answer each other.

It costs almost nothing and asks for no setup. If your notes feel heavy, try a smaller canvas.`,
  },
  {
    title: 'Field Note: Walking Meetings, Revisited',
    category: 'Field Notes',
    tags: ['work', 'health'],
    excerpt: 'Twenty minutes outside beats forty in a conference room. Mostly.',
    publishedDaysAgo: 12,
    content: `I have been taking one meeting a day on foot, with a colleague and no laptop. The rules: two people, one topic, twenty minutes.

Conversations are more honest when nobody is watching a screen. Disagreements soften; decisions arrive faster. The caveat is anything needing numbers or documents, which still belongs at a desk.

Verdict so far: keep it, but only for conversations that are mostly *thinking out loud*.`,
  },
  {
    title: 'Field Note: A Better Morning Page',
    category: 'Field Notes',
    tags: ['writing', 'habits'],
    excerpt: 'Three sentences before email. That is the whole practice.',
    publishedDaysAgo: 19,
    content: `Forget the three-page ritual. My morning page is **three sentences**: what I noticed, what I want to finish, what I will ignore.

Writing them before opening email sets the day's terms before the world proposes its own. It takes under two minutes, which is exactly why it survives busy weeks.

Small enough to keep beats ambitious enough to quit.`,
  },
  {
    title: 'On Keeping a Commonplace Book',
    subtitle: 'A centuries-old technique that still outperforms most apps.',
    category: 'Essays',
    tags: ['notes', 'history', 'reading'],
    excerpt:
      'Before search engines and note apps, readers kept commonplace books. The method still works, and the reasons are instructive.',
    publishedDaysAgo: 31,
    content: `A commonplace book is a personal anthology: passages, quotations, and observations gathered from reading and sorted so they can be found again. Readers have kept them for centuries.

## Why it works

Copying a passage by hand forces you to *read it twice*, once to choose it and once to transcribe it. That second pass is where understanding happens.

## How to start

1. Choose a single notebook. Resist the urge to build a system first.
2. Record the passage, the source, and one line on why it mattered.
3. Review it monthly, and let old entries talk to new ones.

## The digital version

You can do this in any tool, so long as it keeps your entries portable and searchable. The medium matters less than the habit of *transcribing with intent*.

## What you get

Over a year you build something no search engine can: an index of **your** attention.`,
  },
  {
    title: 'Draft: Ten Years of Writing in Public',
    subtitle: 'Lessons, regrets, and one stubborn habit.',
    category: 'Essays',
    tags: ['writing', 'retrospective'],
    excerpt: 'A decade of publishing, in rough notes. Not ready yet.',
    content: `## Outline

- What I got wrong about audience
- The habit that survived everything
- What I would tell a new writer

_Still gathering thoughts. This draft is intentionally unfinished so the portal shows a draft state._`,
  },
  {
    title: 'The Long Case for Plain Text',
    subtitle: 'Edited after publishing, with changes not yet live.',
    category: 'Essays',
    tags: ['plain-text', 'durability'],
    excerpt: 'Plain text outlives every format built to replace it.',
    publishedDaysAgo: 45,
    hasUnpublishedChanges: true,
    content: `Plain text is the cockroach of file formats: unglamorous, indestructible, and everywhere.

## Why it lasts

No vendor owns it. Any device can open it. It diffs cleanly, searches instantly, and compresses to almost nothing.

## The updated section

This paragraph was added after the note was published, so the editor shows an *unpublished changes* badge until you republish.`,
  },
];
