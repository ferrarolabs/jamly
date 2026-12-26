import { failRequest, type Failure } from '../fail-request';

type Handler = (route: { abort: jest.Mock; fulfill: jest.Mock }) => void;

async function routed(kind: Failure) {
  const page = { route: jest.fn() };
  await failRequest(page, '**/rest/v1/**', kind);
  const [pattern, handler] = page.route.mock.calls[0] as [string, Handler];
  const route = { abort: jest.fn(), fulfill: jest.fn() };
  handler(route);
  return { pattern, route };
}

describe('failRequest', () => {
  it('offline aborts the matching request as with no network', async () => {
    const { pattern, route } = await routed('offline');
    expect(pattern).toBe('**/rest/v1/**');
    expect(route.abort).toHaveBeenCalledWith('internetdisconnected');
    expect(route.fulfill).not.toHaveBeenCalled();
  });

  it('server-error answers with a 500', async () => {
    const { route } = await routed('server-error');
    expect(route.fulfill).toHaveBeenCalledWith({ status: 500 });
    expect(route.abort).not.toHaveBeenCalled();
  });

  it('refuses an unknown kind', async () => {
    const page = { route: jest.fn() };
    await expect(failRequest(page, '**', 'slow' as Failure)).rejects.toThrow(
      /unknown kind "slow"/,
    );
    expect(page.route).not.toHaveBeenCalled();
  });
});
