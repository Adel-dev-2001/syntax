import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ChatInput, MAX_IMAGES_PER_MESSAGE } from './ChatInput';

function makeImageFile(name: string, type = 'image/png', sizeBytes = 32): File {
  const content = new Uint8Array(sizeBytes).fill(65);
  return new File([content], name, { type });
}

describe('ChatInput attachment tray and per-message cap', () => {
  it('caps a single message batch at MAX_IMAGES_PER_MESSAGE (15) while showing live count and allowing fresh batches in subsequent messages', async () => {
    const onSendMessage = vi.fn();
    const { container } = render(<ChatInput onSendMessage={onSendMessage} isLoading={false} />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

    const batch1 = Array.from({ length: 18 }, (_, i) => makeImageFile(`shot-${i + 1}.png`));
    fireEvent.change(fileInput, { target: { files: batch1 } });

    await waitFor(() => {
      expect(
        screen.getByText(`${MAX_IMAGES_PER_MESSAGE} / ${MAX_IMAGES_PER_MESSAGE} images`)
      ).toBeInTheDocument();
    });

    expect(screen.getByText('Per-message limit')).toBeInTheDocument();
    expect(screen.getByText(/Attached 15 of 18 images/i)).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: /Attachment \d+/i })).toHaveLength(15);

    const attachBtn = screen.getByRole('button', { name: /Attach image/i });
    expect(attachBtn).toBeDisabled();

    // Send first batch of 15 images
    fireEvent.click(screen.getByTitle('Send message'));
    expect(onSendMessage).toHaveBeenCalledTimes(1);
    expect(onSendMessage.mock.calls[0][1]).toHaveLength(15);

    // Tray clears and attach button re-enables for the next message indefinitely
    expect(screen.queryByLabelText('Attached images tray')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Attach image' })).not.toBeDisabled();

    // Attach another full batch of 15 images in the very next message
    const batch2 = Array.from({ length: 15 }, (_, i) => makeImageFile(`next-${i + 1}.png`));
    fireEvent.change(fileInput, { target: { files: batch2 } });

    await waitFor(() => {
      expect(screen.getByText(`15 / ${MAX_IMAGES_PER_MESSAGE} images`)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTitle('Send message'));
    expect(onSendMessage).toHaveBeenCalledTimes(2);
    expect(onSendMessage.mock.calls[1][1]).toHaveLength(15);
  });

  it('supports removing individual images and clearing the entire tray', async () => {
    const onSendMessage = vi.fn();
    const { container } = render(<ChatInput onSendMessage={onSendMessage} isLoading={false} />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

    const files = [makeImageFile('a.png'), makeImageFile('b.png'), makeImageFile('c.png')];
    fireEvent.change(fileInput, { target: { files } });

    await waitFor(() => {
      expect(screen.getByText(`3 / ${MAX_IMAGES_PER_MESSAGE} images`)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove attachment 2' }));
    expect(screen.getByText(`2 / ${MAX_IMAGES_PER_MESSAGE} images`)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.queryByLabelText('Attached images tray')).not.toBeInTheDocument();
  });

  it('rejects unsupported file formats while preserving valid images in the same selection', async () => {
    const onSendMessage = vi.fn();
    const { container } = render(<ChatInput onSendMessage={onSendMessage} isLoading={false} />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

    const files = [
      makeImageFile('notes.txt', 'text/plain'),
      makeImageFile('valid.webp', 'image/webp'),
    ];
    fireEvent.change(fileInput, { target: { files } });

    await waitFor(() => {
      expect(screen.getByText(`1 / ${MAX_IMAGES_PER_MESSAGE} image`)).toBeInTheDocument();
    });
    expect(screen.getByText(/Unsupported format for "notes.txt"/i)).toBeInTheDocument();
  });
});
