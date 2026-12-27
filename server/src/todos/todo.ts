export interface Todo {
  id: number;
  title: string;
  done: boolean;
  createdAt: Date;
}

export interface TodoPage {
  items: Todo[];
  // Null on the last page.
  nextCursor: string | null;
}
