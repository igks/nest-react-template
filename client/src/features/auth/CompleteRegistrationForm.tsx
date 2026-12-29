import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { showServerError } from '@/lib/form-errors';
import { completeRegistrationSchema } from './schemas';

interface Props {
  email: string;
  onSubmit: (password: string) => Promise<void>;
}

export function CompleteRegistrationForm({ email, onSubmit }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(completeRegistrationSchema),
    defaultValues: { password: '' },
  });

  const submit = handleSubmit(async ({ password }) => {
    try {
      await onSubmit(password);
    } catch (error) {
      showServerError(error, ['password'], setError);
    }
  });

  return (
    <form className="w-full" noValidate onSubmit={submit}>
      <FieldGroup>
        <p className="break-words">Create the account for {email}.</p>
        <FormField
          label="Email"
          type="email"
          autoComplete="username"
          readOnly
          value={email}
        />
        <FormField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          hint="12 to 128 characters. A few unrelated words work well."
          error={errors.password?.message}
          {...register('password')}
        />
        {errors.root?.server?.message && (
          <Alert variant="destructive">
            <AlertDescription>{errors.root.server.message}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" disabled={isSubmitting}>
          Create account
        </Button>
      </FieldGroup>
    </form>
  );
}
