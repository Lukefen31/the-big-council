/** A fake fetch: queue responses, inspect recorded calls. */
export function fakeFetch() {
  const queue = [];
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : undefined });
    if (!queue.length) throw new Error(`unexpected request ${init.method} ${url}`);
    const { status, body, headers } = queue.shift();
    if (body instanceof Error) throw body;
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  };
  f.add = (body, status = 200, headers = {}) => { queue.push({ status, body, headers }); return f; };
  f.calls = calls;
  f.last = () => calls[calls.length - 1];
  return f;
}
