import { useRef, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useBoolean } from '@/hooks/useBoolean';
import { allowedExtensions } from './rules';

interface Props {
  disabled: boolean;
  onUpload: (file: File | undefined) => Promise<boolean>;
}

export function UploadForm({ disabled, onUpload }: Props) {
  const field = useRef<HTMLInputElement>(null);
  const uploading = useBoolean();

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading.value || !field.current) {
      return;
    }
    uploading.setTrue();
    if (await onUpload(field.current.files?.[0])) {
      field.current.value = '';
    }
    uploading.setFalse();
  }

  return (
    <form className="w-full" onSubmit={handleSubmit}>
      <Field>
        <FieldLabel htmlFor="new-file">New file</FieldLabel>
        <div className="flex gap-2">
          <Input
            ref={field}
            id="new-file"
            type="file"
            accept={allowedExtensions.join()}
            aria-describedby="new-file-hint"
            disabled={disabled || uploading.value}
          />
          <Button type="submit" disabled={disabled || uploading.value}>
            {uploading.value ? 'Uploading…' : 'Upload'}
          </Button>
        </div>
        <FieldDescription id="new-file-hint">
          JPEG, PNG, WebP or PDF, up to 10 MB
        </FieldDescription>
      </Field>
    </form>
  );
}
