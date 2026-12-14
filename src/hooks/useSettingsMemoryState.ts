import { Dispatch, SetStateAction, useState } from 'react';
import { AppSettings, MemoryItem } from '../types/chat';
import { ConfirmDialogState } from '../components/settings/DataTab';

interface UseSettingsMemoryStateParams {
  setFormData: (action: SetStateAction<AppSettings>) => void;
  setConfirmDialog: Dispatch<SetStateAction<ConfirmDialogState | null>>;
}

/**
 * Manages memory-item CRUD state and handlers inside the Settings modal.
 */
export function useSettingsMemoryState({
  setFormData,
  setConfirmDialog,
}: UseSettingsMemoryStateParams) {
  const [newMemoryText, setNewMemoryText] = useState('');
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState('');

  const handleAddMemory = () => {
    const text = newMemoryText.trim();
    if (!text) return;

    const newItem: MemoryItem = {
      id: `mem_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      text,
      createdAt: Date.now(),
    };

    setFormData((prev) => ({
      ...prev,
      memoryItems: [newItem, ...(prev.memoryItems || [])],
    }));
    setNewMemoryText('');
  };

  const handleStartEditMemory = (item: MemoryItem) => {
    setEditingMemoryId(item.id);
    setEditingMemoryText(item.text);
  };

  const handleSaveEditMemory = () => {
    if (!editingMemoryId) return;
    const text = editingMemoryText.trim();
    if (!text) return;

    setFormData((prev) => ({
      ...prev,
      memoryItems: (prev.memoryItems || []).map((m) =>
        m.id === editingMemoryId ? { ...m, text } : m
      ),
    }));
    setEditingMemoryId(null);
    setEditingMemoryText('');
  };

  const handleDeleteMemory = (id: string) => {
    setFormData((prev) => ({
      ...prev,
      memoryItems: (prev.memoryItems || []).filter((m) => m.id !== id),
    }));
  };

  const handleClearAllMemories = () => {
    setConfirmDialog({
      title: 'Clear all saved memories?',
      message: 'This permanently removes all saved memory items. This action cannot be undone.',
      confirmLabel: 'Clear memories',
      onConfirm: () => {
        setFormData((prev) => ({
          ...prev,
          memoryItems: [],
        }));
        setConfirmDialog(null);
      },
    });
  };

  return {
    newMemoryText,
    setNewMemoryText,
    editingMemoryId,
    setEditingMemoryId,
    editingMemoryText,
    setEditingMemoryText,
    handleAddMemory,
    handleStartEditMemory,
    handleSaveEditMemory,
    handleDeleteMemory,
    handleClearAllMemories,
  };
}
