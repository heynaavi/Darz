import type { Field } from './lib/parse';
export type { Field };

/** A visit being put together: what has been understood so far, and what is still missing. */
export interface Draft {
  childId?: string;
  candidates?: string[];
  weight?: number;
  height?: number;
  notes: string[];
  followUp?: string;
  low: Field[];
  /** A value she has now said twice, so it is accepted even though it looks unusual. */
  accepted: Partial<Record<Field, number>>;
  tries: { name: number; weight: number; height: number; check: number };
  /** The last sentence she said for this visit, shown back to her so she can see why Darz understood what it did. */
  heard?: string;
  /** A number heard that this child cannot have ("160 kilo"): not taken, and asked for again. */
  dropped?: { field: Field; value: number };
  /** A name she said that is on no list: Darz asks whether to add this child before going on. */
  newName?: string;
}

export const emptyDraft = (childId?: string): Draft => ({
  childId, notes: [], low: [], accepted: {}, tries: { name: 0, weight: 0, height: 0, check: 0 },
});

export type View =
  | { name: 'home'; toast?: string; /** The child she said did not come today. */ absent?: string; /** A line already in her language, said as is. */ line?: string }
  | { name: 'listen'; purpose: 'visit' | 'name' | Field; draft: Draft; feed?: string }
  | { name: 'which'; draft: Draft }
  | { name: 'check'; field: Field; draft: Draft }
  | { name: 'confirm'; draft: Draft }
  | { name: 'result'; childId: string }
  | { name: 'summary' }
  | { name: 'form' }
  | { name: 'newchild'; draft: Draft }
  | { name: 'profile' }
  | { name: 'children' };

export type Sink = (text: string) => void;
