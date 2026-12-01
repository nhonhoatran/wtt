import { DownOutlined } from '@ant-design/icons';
import { Button, Drawer, Flex } from 'antd';
import { useState, type ReactNode } from 'react';

interface ResultsFiltersPhoneProps {
  /** What the chip says: the chosen table ("Bàn T1") or "Bộ lọc", with the number of other filters in use. */
  label: string;
  /** The same filter controls the wide layout shows in a row. */
  children: ReactNode;
}

/** Phone: the filter selects collapse into one chip that opens a bottom sheet. */
export function ResultsFiltersPhone({ label, children }: ResultsFiltersPhoneProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label} <DownOutlined />
      </Button>
      <Drawer open={open} onClose={() => setOpen(false)} placement="bottom" height="auto" title="Bộ lọc" destroyOnHidden>
        <Flex vertical gap="small">
          {children}
        </Flex>
      </Drawer>
    </>
  );
}
