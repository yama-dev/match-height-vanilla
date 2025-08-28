declare const matchHeight: {
  apply(
    elements: string | Element | Element[] | NodeList,
    options?: { byRow?: boolean; target?: Element | null; tolerance?: number }
  ): void;

  scan(root?: Element | Document, options?: { byRow?: boolean; tolerance?: number }): void;
  update(elements?: string | Element | Element[] | NodeList): void;
  destroy(elements: string | Element | Element[] | NodeList): void;
  destroyAll(): void;
  enableAutoUpdate(): void;
  disableAutoUpdate(): void;
};
export default matchHeight;
