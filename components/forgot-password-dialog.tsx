"use client"

import { useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Dialog,
  DialogContent,
  DialogTrigger,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldGroup,
} from "@/components/ui/field"
import { forgotPasswordSchema, type ForgotPasswordValues } from "@/lib/schema"
import { runAuthAction } from "@/components/run-auth-action"
import { authClient } from "@/lib/auth-client"

export function ForgotPasswordDialog() {
  const [open, setOpen] = useState(false)

  const form = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: "",
    },
  })

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) form.reset()
  }

  const handleSubmit = async (email: string) => {
    const ok = await runAuthAction(
      () =>
        authClient.requestPasswordReset({
          email,
          redirectTo: "/reset-password",
        }),
      "Password reset requested!",
      "Password reset error!",
      "If an account with that email exists, we've sent you a link to reset your password.",
      "An error occurred while sending the password reset email. Please try again."
    )
    if (ok) handleOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger className="underline underline-offset-4 hover:text-primary">
        Forgot password?
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Forgot Password</DialogTitle>
        </DialogHeader>
        <form
          id="forgot-password-form"
          noValidate
          onSubmit={(event) => {
            event.stopPropagation()
            void form.handleSubmit((data) => handleSubmit(data.email))(event)
          }}
        >
          <FieldGroup>
            <Controller
              name="email"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid} className="gap-3">
                  <FieldLabel htmlFor="forgot-password-email">Email</FieldLabel>
                  <FieldDescription>
                    If your account is registered with us, we will send a
                    password reset link to your email.
                  </FieldDescription>
                  <Input
                    {...field}
                    id="forgot-password-email"
                    type="email"
                    autoComplete="email"
                    placeholder="m@example.com"
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />
            <Field>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? "Sending..." : "Send Reset Link"}
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  )
}
