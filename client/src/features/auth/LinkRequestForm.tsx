import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { showServerError } from '@/lib/form-errors';
import { linkRequestSchema } from './schemas';

interface Props {
  email: string;
  hint: string;
  onRequest: (request: { email: string }) => Promise<void>;
  onSent: (email: string) => void;
}

export function LinkRequestForm({ email, hint, onRequest, onSent }: Props) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(linkRequestSchema),
    defaultValues: { email },
  });

  const submit = handleSubmit(async (request) => {
    try {
      await onRequest(request);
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
          hint={hint}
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
