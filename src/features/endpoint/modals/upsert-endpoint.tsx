import { useEffect } from "react";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";

import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  type EndpointDetail,
  useEndpointContext,
  useEndpointDetailContext,
} from "@/features/endpoint/context";

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

const upsertEndpointSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Endpoint name is required.")
    .max(120, "Endpoint name must be 120 characters or fewer."),
  forwardUrl: z
    .string()
    .trim()
    .max(2048, "Forward URL must be 2048 characters or fewer.")
    .refine(
      (value: string): boolean => value.length === 0 || isHttpUrl(value),
      "Enter a valid http or https URL.",
    ),
});

type UpsertEndpointFormValues = z.infer<typeof upsertEndpointSchema>;

const EndpointFormModal = ({
  isOpen,
  isEditing,
  endpoint,
  isPending,
  close,
  submit,
}: {
  isOpen: boolean;
  isEditing: boolean;
  endpoint: EndpointDetail | null;
  isPending: boolean;
  close: () => void;
  submit: (values: UpsertEndpointFormValues) => void;
}): ReactNode => {
  const form = useForm<UpsertEndpointFormValues>({
    resolver: zodResolver(upsertEndpointSchema),
    defaultValues: {
      name: "",
      forwardUrl: "",
    },
  });

  const handleClose = (): void => {
    if (isPending) {
      return;
    }
    close();
    form.reset({ name: "", forwardUrl: "" });
  };

  const onSubmit = (values: UpsertEndpointFormValues): void => {
    submit(values);
  };

  // The form library owns the draft; initialize it when its dialog opens.
  useEffect(() => {
    if (isOpen) {
      form.reset({
        name: isEditing ? (endpoint?.name ?? "") : "",
        forwardUrl: isEditing ? (endpoint?.forwardUrl ?? "") : "",
      });
    }
  }, [isOpen, isEditing, endpoint, form]);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open: boolean): void => {
        if (!open) {
          handleClose();
        }
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Edit endpoint" : "New endpoint"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Change the name or forward target. The ingest URL stays the same."
              : "Create an ingest URL and signing secret for a webhook source."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            noValidate
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. Orders webhook"
                      autoComplete="off"
                      autoFocus
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="forwardUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Forward URL (optional)</FormLabel>
                  <FormControl>
                    <Input
                      type="url"
                      inputMode="url"
                      placeholder="https://example.com/webhooks"
                      autoComplete="off"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Leave empty to capture deliveries without forwarding them.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 sm:min-h-9"
                onClick={handleClose}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="min-h-11 sm:min-h-9"
                disabled={isPending}
              >
                {isPending
                  ? isEditing
                    ? "Saving changes..."
                    : "Creating endpoint..."
                  : isEditing
                    ? "Save changes"
                    : "Create endpoint"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export const UpsertEndpointModal = (): ReactNode => {
  const { action, setAction, setSelectedEndpoint, createMutation } =
    useEndpointContext();
  return (
    <EndpointFormModal
      isOpen={action === "create"}
      isEditing={false}
      endpoint={null}
      isPending={createMutation.isPending}
      close={(): void => {
        setAction(null);
        setSelectedEndpoint(null);
      }}
      submit={(values: UpsertEndpointFormValues): void => {
        createMutation.mutate({
          name: values.name,
          ...(values.forwardUrl ? { forwardUrl: values.forwardUrl } : {}),
        });
      }}
    />
  );
};

export const EditEndpointModal = (): ReactNode => {
  const {
    action,
    selectedEndpoint,
    setAction,
    setSelectedEndpoint,
    updateMutation,
  } = useEndpointDetailContext();
  return (
    <EndpointFormModal
      isOpen={action === "update" && selectedEndpoint !== null}
      isEditing
      endpoint={selectedEndpoint}
      isPending={updateMutation.isPending}
      close={(): void => {
        setAction(null);
        setSelectedEndpoint(null);
      }}
      submit={(values: UpsertEndpointFormValues): void => {
        if (selectedEndpoint) {
          updateMutation.mutate({
            id: selectedEndpoint.id,
            name: values.name,
            forwardUrl: values.forwardUrl || null,
          });
        }
      }}
    />
  );
};
