import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { showServerError } from '@/lib/form-errors';
import { requestResetLink } from '@/lib/session';
import { forgotPasswordSchema } from './schemas';

interface Props {
  email: string;
  onSent: (email: string) => void;
}

export function ForgotPasswordForm({ email, onSent }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email },
  });

  const submit = handleSubmit(async (request) => {
    try {
      await requestResetLink(request);
      onSent(request.email);
    } catch (error) {
      showServerError(error, ['email'], setError);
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
          hint="We send you a link to choose a new password."
          error={errors.email?.message}
          {...register('email')}
        />
        {errors.root?.server?.message && (
          <Alert variant="destructive">
            <AlertDescription>{errors.root.server.message}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" disabled={isSubmitting}>
          Send the link
        </Button>
      </FieldGroup>
    </form>
  );
}
