import { useState, type ComponentProps } from 'react';

import { useAuth } from '@/auth/useAuth';
import { ErrorMessage } from '@/components/ErrorState';
import { Button } from '@/components/ui/button';

export function SignOutButton(props: Omit<ComponentProps<typeof Button>, 'onClick' | 'children'>) {
  const { signOut } = useAuth();
  const [failed, setFailed] = useState(false);

  async function handleClick() {
    setFailed(false);
    try {
      await signOut();
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <Button type="button" {...props} onClick={() => void handleClick()}>
        Sign out
      </Button>
      <ErrorMessage error={failed && "Couldn't sign out, so you're still signed in. Try again."} />
    </>
  );
}
