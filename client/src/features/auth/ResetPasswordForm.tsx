import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { showServerError } from '@/lib/form-errors';
import { HttpError } from '@/lib/http';
import { resetPassword } from '@/lib/session';
import { resetPasswordSchema } from './schemas';

interface Props {
  token: string;
  onSaved: () => void;
  onLinkRefused: (message: string) => void;
}

export function ResetPasswordForm({ token, onSaved, onLinkRefused }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: '' },
  });

  const submit = handleSubmit(async ({ newPassword }) => {
    try {
      await resetPassword({ token, newPassword });
      onSaved();
    } catch (error) {
      if (isLinkRefused(error)) {
        onLinkRefused(error.message);
      } else {
        showServerError(error, ['newPassword'], setError);
      }
    }
  });

  return (
    <form className="w-full" noValidate onSubmit={submit}>
      <FieldGroup>
        <FormField
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          hint="12 to 128 characters. A few unrelated words work well."
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        {errors.root?.server?.message && (
          <Alert variant="destructive">
            <AlertDescription>{errors.root.server.message}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" disabled={isSubmitting}>
          Save the new password
        </Button>
      </FieldGroup>
    </form>
  );
}

function isLinkRefused(error: unknown): error is HttpError {
  return (
    error instanceof HttpError &&
    error.status === 400 &&
    error.details.length === 0
  );
}
