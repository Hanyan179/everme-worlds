import { fireEvent, screen, within } from '@testing-library/react';

/** Exercise the real Radix portal; native selectOptions/change events bypass this UI. */
export async function chooseAdminSelectOption(trigger: HTMLElement, label: string) {
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const listbox = await screen.findByRole('listbox');
  fireEvent.click(within(listbox).getByRole('option', { name: label }));
}

export async function adminSelectOptionLabels(trigger: HTMLElement): Promise<string[]> {
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const listbox = await screen.findByRole('listbox');
  const labels = within(listbox)
    .getAllByRole('option')
    .map((option) => option.textContent);
  fireEvent.keyDown(listbox, { key: 'Escape' });
  return labels;
}
