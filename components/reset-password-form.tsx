"use client"

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Field, FieldLabel, FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"
import { useSearchParams, useRouter } from "next/navigation"
import { useForm, Controller } from "react-hook-form"
import { messagesOf } from "@/lib/utils"
import { zodResolver } from "@hookform/resolvers/zod"
import { PasswordRequirementsHover } from "@/components/password-requirements-hover"
import { runAuthAction } from "@/components/run-auth-action"
import Link from "next/link"
import { resetPasswordSchema, type ResetPasswordValues } from "@/lib/schema"

export function ResetPasswordForm() {
  const searchParams = useSearchParams()
  const router = useRouter()

  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    criteriaMode: "all",
    defaultValues: {
      newPassword: "",
      confirmPassword: "",
    },
  })

  const token = searchParams.get("token")

  if (!token) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Link expired</CardTitle>
        </CardHeader>
        <CardContent>
          <p>This password reset link is invalid or has expired.</p>
          <Link href="/forgot-password">Request a new link</Link>
        </CardContent>
      </Card>
    )
  }

  const handleSubmit = async (newPassword: string) => {
    const ok = await runAuthAction(
      () => authClient.resetPassword({ newPassword, token }),
      "Password reset successful!",
      "Failed to reset password",
      "Your password has been reset. You can now log in.",
      "The reset link may have expired. Please request a new one."
    )
    if (ok) {
      router.replace("/login")
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Set New Password</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          id="reset-password-form"
          onSubmit={form.handleSubmit((data) => handleSubmit(data.newPassword))}
          className="mt-4 grid gap-3"
        >
          <Controller
            name="newPassword"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="newPassword">
                  Password <PasswordRequirementsHover />
                </FieldLabel>
                <Input
                  {...field}
                  id="newPassword"
                  type="password"
                  placeholder="Enter your new password"
                  autoComplete="new-password"
                  aria-invalid={fieldState.invalid}
                />
                {fieldState.invalid && (
                  <>
                    <p className="text-sm text-destructive">Password must:</p>
                    <FieldError errors={messagesOf(fieldState.error!)} />
                  </>
                )}
              </Field>
            )}
          />
          <Controller
            name="confirmPassword"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="confirmPassword">
                  Confirm Password
                </FieldLabel>
                <Input
                  {...field}
                  id="confirmPassword"
                  type="password"
                  placeholder="Confirm your new password"
                  autoComplete="new-password"
                  aria-invalid={fieldState.invalid}
                />
                {fieldState.invalid && (
                  <FieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Resetting..." : "Reset Password"}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
