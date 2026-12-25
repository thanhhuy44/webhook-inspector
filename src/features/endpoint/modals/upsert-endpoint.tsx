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
import { useEndpointContext } from "@/features/endpoint/context";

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

export const UpsertEndpointModal = (): ReactNode => {
  const {
    action,
    setAction,
    selectedEndpoint,
    setSelectedEndpoint,
    createMutation,
  } = useEndpointContext();

  const form = useForm<UpsertEndpointFormValues>({
    resolver: zodResolver(upsertEndpointSchema),
    defaultValues: {
      name: "",
      forwardUrl: "",
    },
  });

  useEffect(() => {
    if (action === "create") {
      form.reset({ name: "", forwardUrl: "" });
    }
  }, [action, selectedEndpoint, form]);

  const isPending = createMutation.isPending;
  const isOpen = action === "create";

  const handleClose = (): void => {
    if (isPending) {
      return;
    }
    setAction(null);
    setSelectedEndpoint(null);
    form.reset({ name: "", forwardUrl: "" });
  };

  const onSubmit = (values: UpsertEndpointFormValues): void => {
    const name = values.name.trim();
    const forwardUrl = values.forwardUrl.trim();
    createMutation.mutate({
      name,
      ...(forwardUrl.length > 0 ? { forwardUrl } : {}),
    });
  };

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
          <DialogTitle>New endpoint</DialogTitle>
          <DialogDescription>
            Create an ingest URL and signing secret for a webhook source.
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
                {isPending ? "Creating endpoint..." : "Create endpoint"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};
