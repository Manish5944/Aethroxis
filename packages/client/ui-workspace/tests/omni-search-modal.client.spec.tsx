// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { OmniSearchModal } from '../src/client/search/OmniSearchModal.tsx'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'

afterEach(cleanup)

describe('OmniSearchModal', () => {
  const mockSessions: SessionListState = {
    ids: [SessionId('s1'), SessionId('s2')],
    byId: {
      [SessionId('s1')]: {
        id: SessionId('s1'),
        displayTitle: 'Chat Session One',
        blank: false,
        running: false,
        retainedBy: {},
        updatedAt: 1000,
      },
      [SessionId('s2')]: {
        id: SessionId('s2'),
        displayTitle: 'Chat Session Two',
        blank: false,
        running: false,
        retainedBy: {},
        updatedAt: 2000,
      },
    },
    phase: 'ready',
    projectionsBySession: {},
  }

  it('renders nothing when open is false', () => {
    const { container } = render(<OmniSearchModal open={false} onClose={vi.fn()} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders all by default and runs New chat', () => {
    const startSession = vi.fn()
    const onClose = vi.fn()

    render(
      <OmniSearchModal
        open={true}
        onClose={onClose}
        startSession={startSession}
      />,
    )

    expect(screen.getByPlaceholderText('Search actions, chats...')).toBeTruthy()
    expect(screen.getByText('Quick actions')).toBeTruthy()
    expect(screen.getByText('New chat')).toBeTruthy()
    expect(screen.getByText('Open folder')).toBeTruthy()

    fireEvent.click(screen.getByText('New chat'))
    expect(startSession).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('navigates to settings section when settings row clicked', () => {
    const openSettingsSection = vi.fn()
    const onClose = vi.fn()

    render(
      <OmniSearchModal
        open={true}
        onClose={onClose}
        openSettingsSection={openSettingsSection}
      />,
    )

    expect(screen.getByText('Settings')).toBeTruthy()
    expect(screen.getByText('General')).toBeTruthy()
    expect(screen.getByText('Keyboard shortcuts')).toBeTruthy()

    fireEvent.click(screen.getByText('General'))
    expect(openSettingsSection).toHaveBeenCalledWith('general')
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('switches to Chats tab and displays chat sessions', () => {
    const openSession = vi.fn()
    const onClose = vi.fn()

    render(
      <OmniSearchModal
        open={true}
        onClose={onClose}
        openSession={openSession}
        sessions={mockSessions}
      />,
    )

    // Click Chats tab pill
    fireEvent.click(screen.getByRole('button', { name: 'Chats' }))
    expect(screen.getByPlaceholderText('Search chats')).toBeTruthy()
    expect(screen.getByText('Chat Session One')).toBeTruthy()
    expect(screen.getByText('Chat Session Two')).toBeTruthy()

    fireEvent.click(screen.getByText('Chat Session One'))
    expect(openSession).toHaveBeenCalledWith(SessionId('s1'))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('switches to Files tab and opens folder picker dialog', async () => {
    const listDirectory = vi.fn().mockResolvedValue({
      path: 'C:\\Users\\MANISH',
      home: 'C:\\Users\\MANISH',
      crumbs: [
        { name: 'C:\\', path: 'C:\\', hidden: false },
        { name: 'Users', path: 'C:\\Users', hidden: false },
        { name: 'MANISH', path: 'C:\\Users\\MANISH', hidden: false },
      ],
      entries: [
        { name: 'AppData', path: 'C:\\Users\\MANISH\\AppData', hidden: false },
        { name: 'Desktop', path: 'C:\\Users\\MANISH\\Desktop', hidden: false },
      ],
      truncated: false,
    })

    render(
      <OmniSearchModal
        open={true}
        onClose={vi.fn()}
        listDirectory={listDirectory}
      />,
    )

    // Switch to Files tab
    fireEvent.click(screen.getByRole('button', { name: 'Files' }))
    expect(screen.getByPlaceholderText('Search files')).toBeTruthy()
    expect(screen.getByText('Choose a folder to search files')).toBeTruthy()

    // Click Choose folder... dropdown trigger
    const triggers = screen.getAllByRole('button', { name: /Choose folder.../ })
    fireEvent.click(triggers[0]!)
    // Click dropdown menu item
    const dropdownItem = screen.getAllByRole('button', { name: 'Choose folder...' })[1]!
    fireEvent.click(dropdownItem)

    // Folder picker modal should open
    expect(await screen.findByRole('dialog', { name: 'Choose search folder' })).toBeTruthy()
    expect(screen.getByDisplayValue('C:\\Users\\MANISH')).toBeTruthy()
    expect(await screen.findByText('Desktop')).toBeTruthy()

    // Click Choose button
    fireEvent.click(screen.getByRole('button', { name: 'Choose' }))
    // Folder modal closes and folder is selected
    expect(screen.queryByRole('dialog', { name: 'Choose search folder' })).toBeNull()
  })

  it('switches to Text tab and operates with folder selection identically to Files', async () => {
    const listDirectory = vi.fn().mockImplementation(async (targetPath?: string) => {
      if (targetPath === 'C:\\Users') {
        return {
          path: 'C:\\Users',
          home: 'C:\\Users\\MANISH',
          crumbs: [],
          entries: [
            { name: 'Default', path: 'C:\\Users\\Default', hidden: false },
            { name: 'kmant', path: 'C:\\Users\\kmant', hidden: false },
            { name: 'MANISH', path: 'C:\\Users\\MANISH', hidden: false },
            { name: 'User3', path: 'C:\\Users\\User3', hidden: false },
          ],
          truncated: false,
        }
      }
      return {
        path: 'C:\\Users\\MANISH',
        home: 'C:\\Users\\MANISH',
        crumbs: [],
        entries: [
          { name: 'Documents', path: 'C:\\Users\\MANISH\\Documents', hidden: false },
          { name: 'Projects', path: 'C:\\Users\\MANISH\\Projects', hidden: false },
        ],
        truncated: false,
      }
    })

    render(
      <OmniSearchModal
        open={true}
        onClose={vi.fn()}
        listDirectory={listDirectory}
      />,
    )

    // Switch to Text tab
    fireEvent.click(screen.getByRole('button', { name: 'Text' }))
    expect(screen.getByPlaceholderText('Search text')).toBeTruthy()
    expect(screen.getByText('Choose a folder to search text')).toBeTruthy()

    // Open folder picker from Text tab
    const triggers = screen.getAllByRole('button', { name: /Choose folder.../ })
    fireEvent.click(triggers[0]!)
    const dropdownItem = screen.getAllByRole('button', { name: 'Choose folder...' })[1]!
    fireEvent.click(dropdownItem)

    expect(await screen.findByRole('dialog', { name: 'Choose search folder' })).toBeTruthy()
    expect(await screen.findByText('Projects')).toBeTruthy()

    // Click up arrow to navigate from C:\Users\MANISH to C:\Users
    const upButton = screen.getByRole('button', { name: 'Up to parent folder' })
    fireEvent.click(upButton)

    // C:\Users lists real user accounts on the machine
    expect(await screen.findByText('kmant')).toBeTruthy()
    expect(screen.getByText('User3')).toBeTruthy()
    expect(screen.getByText('MANISH')).toBeTruthy()

    // Click Select current folder
    fireEvent.click(screen.getByRole('button', { name: 'Select current folder' }))
    expect(screen.queryByRole('dialog', { name: 'Choose search folder' })).toBeNull()
    expect(await screen.findByText('Folder: C:\\Users')).toBeTruthy()
  })
})
