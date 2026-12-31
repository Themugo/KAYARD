import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import ChatView from '../../features/ChatView';
import { getMyChats, getChatMessages } from '../../services/chatApi';

vi.mock('../../services/chatApi', async (importOriginal) => ({
  ...await importOriginal(),
  getMyChats: vi.fn().mockResolvedValue([]),
  getChatMessages: vi.fn().mockResolvedValue([]),
  sendChatMessage: vi.fn(),
  markChatSeen: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../context/SocketContext', () => ({
  useSocket: () => ({ connected: false, joinMessages: vi.fn(), leaveChannel: vi.fn() }),
}));

const CurrentLocation = () => {
  const location = useLocation();
  return <output data-testid="current-location">{location.pathname}{location.search}</output>;
};

describe('Canonical ChatView', () => {
  afterEach(() => cleanup());
  it('renders the unified communication surface', async () => {
    render(<MemoryRouter><ChatView user={{ id: 'u1', name: 'Test User', role: 'buyer' }} /></MemoryRouter>);
    // "Unified Operations Communication Center" never existed in the actual
    // component (UnifiedCommunicationHub renders a "KAYARD MESSAGES" eyebrow
    // and a "Your conversations" <h1 id="messages-heading">) - this
    // assertion was stale from an earlier draft and always failed. Assert
    // the real, current heading instead.
    expect(await screen.findByText(/Your conversations/i)).toBeInTheDocument();
  });


  it('uses a subordinate heading when embedded in the unified personal dashboard', async () => {
    render(<MemoryRouter><ChatView embedded user={{ id: 'u1', name: 'Test User', role: 'user' }} /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Your conversations', level: 2 })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your conversations', level: 1 })).not.toBeInTheDocument();
  });


  it('provides an explicit inbox refresh control in the unified chat surface', async () => {
    render(<MemoryRouter><ChatView embedded user={{ id: 'u1', name: 'Test User', role: 'user' }} /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: /Refresh inbox/i })).toBeInTheDocument();
  });

  it('retries the exact enquiry conversation instead of selecting a different seller', async () => {
    const ts = '2026-12-31T12:00:00Z';
    const thread = (id, name) => ({ id, participants:[{id:'u1',name:'Buyer'},{id:name,name,publicRole:'Dealer'}],car:{id:'car-'+id,title:name+' vehicle',price:1250000,images:[]},lastMessageAt:ts,updatedAt:ts,unreadCount:0 });
    const previousScroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    getChatMessages.mockClear();
    getMyChats.mockRejectedValueOnce(new Error('temporary network failure')).mockResolvedValueOnce([thread('other','Other seller'),thread('requested','Requested seller')]);
    try {
      render(<MemoryRouter><ChatView user={{ id:'u1',name:'Buyer',role:'user' }} initialThreadId="requested" /></MemoryRouter>);
      await screen.findByText(/Conversations could not be loaded right now/);
      fireEvent.click(screen.getByRole('button',{name:/Refresh inbox/i}));
      await waitFor(() => expect(getChatMessages).toHaveBeenCalledWith('requested'));
      expect(getChatMessages).not.toHaveBeenCalledWith('other');
    } finally { HTMLElement.prototype.scrollIntoView = previousScroll; }
  });

  it('shows a private sign-in gate without empty inbox counts to signed-out visitors', () => {
    render(<MemoryRouter initialEntries={['/?nav=chat']}><ChatView user={null} /><CurrentLocation /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /Your conversations, kept private/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign in to Messages/i })).toBeInTheDocument();
    expect(screen.queryByText('Conversations')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sign in to Messages/i }));
    expect(screen.getByTestId('current-location').textContent).toBe('/login?next=%2F%3Fnav%3Dchat');
  });
});
