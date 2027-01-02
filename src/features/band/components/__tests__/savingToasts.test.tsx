/**
 * The four saving actions, from the button to the toast, with only the
 * repository faked (issue 78). The link's page and sign-in start no toast.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import JoinScreen from '../../../../../app/join/[code]';
import { ToastProvider } from '@/components';
import { SignInForm } from '@/features/auth';
import { bandFailure } from '../../api/bandErrors';
import * as repo from '../../api/band.repo';
import { CreateBandForm } from '../CreateBandForm';
import { InviteCard } from '../InviteCard';
import { JoinByCodeForm } from '../JoinByCodeForm';
import { MyRosterRow } from '../MyRosterRow';

let mockUser: { id: string } | null = { id: 'u-1' };

jest.mock('../../api/band.repo');
jest.mock('@/features/auth/AuthProvider', () => ({ useAuthUser: () => mockUser }));
jest.mock('@/features/auth/api/auth.repo', () => ({
  signInWithPassword: async () => ({
    ok: false,
    failure: { reason: 'offline', message: 'No signal at sign-in.' },
  }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `jamly://${path}` }));
jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  useLocalSearchParams: () => ({ code: 'a1b2c3d4e5f6' }),
}));

const mockRepo = jest.mocked(repo);
const band = {
  id: 'b-1',
  name: 'The Midnight Hours',
  inviteCode: 'a1b2c3d4e5f6',
  inviteExpiresAt: '2099-09-23T09:00:00.000Z',
  createdBy: 'u-1',
  createdAt: '2026-09-16T09:00:00.000Z',
};
const me = {
  userId: 'u-1',
  displayName: 'Elia',
  role: 'leader' as const,
  instruments: ['drums'],
  joinedAt: '2026-09-16T09:00:00.000Z',
};
const offline = { ok: false, failure: bandFailure('offline') } as const;

async function open(ui: ReactElement) {
  const user = userEvent.setup();
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>,
  );
  const press = (name: string) => user.press(screen.getByRole('button', { name }));
  return { user, press };
}

beforeEach(() => {
  mockRepo.updateMyInstruments.mockReset();
  mockRepo.createBand.mockReset();
  mockRepo.rotateInviteCode.mockReset();
  mockRepo.joinBandByCode.mockReset();
  mockUser = { id: 'u-1' };
});

describe('saving my instruments', () => {
  const row = <MyRosterRow bandId="b-1" member={me} />;

  it('R1: says what the database now holds', async () => {
    mockRepo.updateMyInstruments.mockResolvedValue({
      ok: true,
      instruments: ['drums', 'vox'],
    });
    const { press } = await open(row);
    await press('Edit');
    await press('Save');

    expect(screen.getByText('Instruments saved')).toBeTruthy();
    expect(screen.getByText('You play drums, vox.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('R2, R3: a failure gives the reason once and keeps the draft', async () => {
    mockRepo.updateMyInstruments.mockResolvedValue(offline);
    const { press } = await open(row);
    await press('Edit');
    await press('Add vox');
    await press('Save');

    expect(screen.getByText('Instruments not saved')).toBeTruthy();
    expect(screen.getAllByText(/Can't reach Jamly/)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Remove vox' })).toBeTruthy();
  });

  it('R17: a second failure gives its own reason', async () => {
    mockRepo.updateMyInstruments
      .mockResolvedValueOnce(offline)
      .mockResolvedValueOnce({ ok: false, failure: bandFailure('notInBand') });
    const { press } = await open(row);
    await press('Edit');
    await press('Save');
    await press('Save');

    expect(screen.getByText('You may no longer be in this band.')).toBeTruthy();
    expect(screen.queryByText("Can't reach Jamly.")).toBeNull();
  });

  it('says so when nobody is signed in, instead of nothing', async () => {
    mockUser = null;
    const { press } = await open(row);
    await press('Edit');
    await press('Save');

    expect(screen.getByText('Your sign-in has expired.')).toBeTruthy();
    expect(mockRepo.updateMyInstruments).not.toHaveBeenCalled();
  });
});

describe('creating a band', () => {
  it('R1: the toast shows and the screen moves on', async () => {
    const onCreated = jest.fn();
    mockRepo.createBand.mockResolvedValue({ ok: true, band });
    const { user, press } = await open(<CreateBandForm onCreated={onCreated} />);
    await user.type(screen.getByLabelText('Band name'), 'The Midnight Hours');
    await press('Create band');

    expect(screen.getByText('Band created')).toBeTruthy();
    expect(onCreated).toHaveBeenCalledWith(band);
  });

  it('R2, R3: a failure keeps the name', async () => {
    const onCreated = jest.fn();
    mockRepo.createBand.mockResolvedValue(offline);
    const { user, press } = await open(<CreateBandForm onCreated={onCreated} />);
    await user.type(screen.getByLabelText('Band name'), 'The Midnight Hours');
    await press('Create band');

    expect(screen.getByText('Band not created')).toBeTruthy();
    expect(screen.getAllByText(/Can't reach Jamly/)).toHaveLength(1);
    expect(screen.getByDisplayValue('The Midnight Hours')).toBeTruthy();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('offers no second "Create band" before the toast shows', async () => {
    mockRepo.createBand.mockResolvedValue({ ok: true, band });
    let finishRefetch = () => {};
    const refetch = jest
      .spyOn(QueryClient.prototype, 'invalidateQueries')
      .mockReturnValue(new Promise((done) => (finishRefetch = done)));
    const { user, press } = await open(<CreateBandForm onCreated={jest.fn()} />);
    await user.type(screen.getByLabelText('Band name'), 'The Midnight Hours');
    await press('Create band');

    expect(screen.queryByText('Band created')).toBeNull();
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled();

    await act(async () => finishRefetch());
    expect(screen.getByText('Band created')).toBeTruthy();
    refetch.mockRestore();
  });

  it('R20: "go" on a name of only spaces does nothing', async () => {
    const { user } = await open(<CreateBandForm onCreated={jest.fn()} />);
    await user.type(screen.getByLabelText('Band name'), '   ', { submitEditing: true });

    expect(mockRepo.createBand).not.toHaveBeenCalled();
    expect(screen.queryByTestId('toast')).toBeNull();
  });
});

describe('resetting the invite link', () => {
  it.each([
    ['R1: it worked', { ok: true, band } as const, 'Link reset'],
    ["R2: it didn't", offline, 'Link not reset'],
  ])('%s', async (_name, result, title) => {
    mockRepo.rotateInviteCode.mockResolvedValue(result);
    const { press } = await open(<InviteCard band={band} role="leader" />);
    await press('Reset link');

    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.queryAllByText(/Can't reach Jamly/)).toHaveLength(result.ok ? 0 : 1);
  });
});

describe('joining with a code', () => {
  it('R1: names the band', async () => {
    mockRepo.joinBandByCode.mockResolvedValue({
      ok: true,
      outcome: 'joined',
      bandId: 'b-1',
      bandName: 'The Midnight Hours',
    });
    const { user, press } = await open(<JoinByCodeForm />);
    await user.type(screen.getByLabelText('Invite code'), 'a1b2c3d4e5f6');
    await press('Join a band');

    expect(screen.getByText("You're in")).toBeTruthy();
    expect(screen.getByText('You joined The Midnight Hours.')).toBeTruthy();
  });

  it('R2, R3: a code the database does not know keeps what was typed', async () => {
    mockRepo.joinBandByCode.mockResolvedValue({ ok: false, outcome: 'invalid' });
    const { user, press } = await open(<JoinByCodeForm />);
    await user.type(screen.getByLabelText('Invite code'), 'aaaaaaaaaaaa');
    await press('Join a band');

    expect(screen.getByText("You haven't joined")).toBeTruthy();
    expect(screen.getAllByText("That code doesn't match any band.")).toHaveLength(1);
    expect(screen.getByDisplayValue('aaaaaaaaaaaa')).toBeTruthy();
  });

  it.each(['??', '100%'])('R4: "%s" is answered at the field', async (text) => {
    const { user, press } = await open(<JoinByCodeForm />);
    await user.type(screen.getByLabelText('Invite code'), text);
    await press('Join a band');

    expect(
      screen.getByText(
        "That doesn't look like an invite code. Paste the whole link or the code.",
      ),
    ).toBeTruthy();
    expect(mockRepo.joinBandByCode).not.toHaveBeenCalled();
    expect(screen.queryByTestId('toast')).toBeNull();
  });
});

describe('R14: no toast', () => {
  it("on the invite link's page when it fails", async () => {
    mockRepo.joinBandByCode.mockResolvedValue({ ok: false, outcome: 'expired' });
    await open(<JoinScreen />);

    expect(
      await screen.findByText('That invite has expired. Ask your band leader for a new one.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  it("on the invite link's page when it works", async () => {
    mockRepo.joinBandByCode.mockResolvedValue({
      ok: true,
      outcome: 'joined',
      bandId: 'b-1',
      bandName: 'The Midnight Hours',
    });
    await open(<JoinScreen />);

    expect(await screen.findByText("You're in.")).toBeTruthy();
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  it('on the sign-in form', async () => {
    const { user, press } = await open(<SignInForm />);
    await user.type(screen.getByLabelText('Email'), 'elia@band.com');
    await user.type(screen.getByLabelText('Password'), 'paradiddle');
    await press('Sign in');

    expect(screen.getByText('No signal at sign-in.')).toBeTruthy();
    expect(screen.queryByTestId('toast')).toBeNull();
  });
});
