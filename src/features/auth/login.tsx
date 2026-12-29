import { useForm } from "react-hook-form";

import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { AuthCard } from "@/features/auth/components/auth-card";
import { type LoginFormValues, loginSchema } from "@/features/auth/schema";
import { authClient } from "@/lib/auth/client";

export const LoginPage = (): React.ReactNode => {
  const navigate = useNavigate();

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (values: LoginFormValues): Promise<void> => {
    form.clearErrors("root");
    const { error } = await authClient.signIn.email({
      email: values.email,
      password: values.password,
    });

    if (error) {
      const message =
        error.message ?? "Invalid email or password. Please try again.";
      toast.error(message);
      form.setError("root", { message });
      return;
    }

    toast.success("Signed in successfully!");
    navigate({ to: "/" });
  };

  const rootError = form.formState.errors.root?.message;

  return (
    <AuthCard
      title="Sign In"
      description="Enter your email and password to access your account."
      footer={
        <p className="text-muted-foreground w-full text-center text-sm">
          Don&apos;t have an account?{" "}
          <Link
            to="/register"
            className="text-primary font-medium underline underline-offset-4 hover:opacity-80"
          >
            Sign up
          </Link>
        </p>
      }
    >
      <Form {...form}>
        <form
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-4"
        >
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <Input
                    type="email"
                    placeholder="name@example.com"
                    autoComplete="email"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Password</FormLabel>
                <FormControl>
                  <Input
                    type="password"
                    placeholder="••••••••"
                    autoComplete="current-password"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {rootError ? (
            <div
              role="alert"
              className="border-destructive/20 bg-destructive/10 text-red-700 dark:text-destructive rounded-lg border px-3 py-2 text-sm"
            >
              {rootError}
            </div>
          ) : null}

          <Button
            type="submit"
            className="w-full"
            disabled={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? "Signing in..." : "Sign In"}
          </Button>
        </form>
      </Form>
    </AuthCard>
  );
};
