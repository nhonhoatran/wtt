// A web preview keeps its bearer only for this page lifetime. Never put it in browser storage.
let token: string | null = null;
export const tokenStore = {
  read: async () => token,
  write: async (value: string) => { token = value; },
  clear: async () => { token = null; },
};
