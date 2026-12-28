import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { showServerError } from '@/lib/form-errors';
import { HttpError } from '@/lib/http';
import { changePassword } from '@/lib/session';
import { changePasswordSchema } from './schemas';

interface Props {
  onChanged: () => void;
}

export function ChangePasswordForm({ onChanged }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  const submit = handleSubmit(async (passwords) => {
    try {
      await changePassword(passwords);
      onChanged();
    } catch (error) {
      if (error instanceof HttpError && error.status === 403) {
        setError(
          'currentPassword',
          { type: 'server', message: error.message },
          { shouldFocus: true },
        );
      } else {
        showServerError(error, ['currentPassword', 'newPassword'], setError);
      }
    }
  });

  return (
    <form className="w-full" noValidate onSubmit={submit}>
      <FieldGroup>
        <FormField
          label="Current password"
          type="password"
          autoComplete="current-password"
          required
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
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
          Change password
        </Button>
      </FieldGroup>
    </form>
  );
}
