import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { showServerError } from '@/lib/form-errors';

interface Credentials {
  email: string;
  password: string;
}

interface Props {
  button: string;
  schema: z.ZodType<Credentials, Credentials>;
  isNew?: boolean;
  onSubmit: (credentials: Credentials) => Promise<void>;
}

export function CredentialsForm({
  button,
  schema,
  isNew = false,
  onSubmit,
}: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async (credentials) => {
    try {
      await onSubmit(credentials);
    } catch (error) {
      showServerError(error, ['email', 'password'], setError);
    }
  });

  return (
    <form className="w-full" noValidate onSubmit={submit}>
      <FieldGroup>
        <FormField
          label="Email"
          type="email"
          autoComplete="username"
          required
          error={errors.email?.message}
          {...register('email')}
        />
        <FormField
          label="Password"
          type="password"
          autoComplete={isNew ? 'new-password' : 'current-password'}
          required
          hint={
            isNew
              ? '12 to 128 characters. A few unrelated words work well.'
              : undefined
          }
          error={errors.password?.message}
          {...register('password')}
        />
        {errors.root?.server?.message && (
          <Alert variant="destructive">
            <AlertDescription>{errors.root.server.message}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" disabled={isSubmitting}>
          {button}
        </Button>
      </FieldGroup>
    </form>
  );
}
