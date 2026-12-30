export function createClient(_url, _key, options = {}) {
  const fetcher = options.global?.fetch || fetch;
  const session = { user: { id: "user-1", email: "test@example.test", created_at: "2026-01-01T00:00:00Z" }, access_token: "test-token" };
  const request = async (path, body, method = "GET") => {
    const response = await fetcher(`/mock-api/${path}`, {
      method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
    });
    return response.json();
  };
  const auth = {
    getSession: async () => ({ data: { session }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => { await request("signout"); return { error: null }; },
  };
  return {
    auth,
    rpc: (name, args) => request(`rpc/${name}`, args || {}, "POST"),
    from: (name) => {
      let single = false;
      const query = new Proxy({}, {
        get(_target, property) {
          if (property === "then") return (resolve, reject) => request(`table/${name}`).then((result) => resolve({ ...result, data: single ? null : result.data }), reject);
          return () => { if (property === "single" || property === "maybeSingle") single = true; return query; };
        },
      });
      return query;
    },
    functions: { invoke: async (name) => request(`edge/${name}`) },
    storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) },
    realtime: { setAuth: async () => {} },
    channel: () => {
      const channel = { on: () => channel, subscribe: () => channel, send: async () => {} };
      return channel;
    },
    removeChannel: async () => {},
  };
}
