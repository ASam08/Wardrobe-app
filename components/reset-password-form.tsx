"use client"

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"
import { useState } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { toast } from "@/components/ui/toast"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { passwordSchema } from "@/lib/schema"
import { PasswordRequirementsHover } from "@/components/password-requirements-hover"
import { runAuthAction } from "@/components/account/run-auth-action"

const ResetPasswordFormSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: passwordSchema,
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })

export function ResetPasswordForm() {
  const [isPending, setIsPending] = useState(false)
  const searchParams = useSearchParams()
  const token = searchParams.get("token")
  const router = useRouter()

  const form = useForm({
    resolver: zodResolver(ResetPasswordFormSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  })

  const handleSubmit = async (newPassword: string) => {
    setIsPending(true)
    if (!token) {
      toast.add({
        title: "Invalid password reset link!",
        description: "The password reset link is missing a token.",
        timeout: 5000,
        type: "error",
      })
      setIsPending(false)
      return
    } else {
      const ok = await runAuthAction(
        () => authClient.resetPassword({ newPassword, token }),
        "Password reset successful!",
        "Failed to reset password"
        // "Your password has been reset. You can now log in.",
        // "The reset link may have expired. Please request a new one."
      )
      setIsPending(false)
      if (ok) {
        router.push("/login")
      }
    }
  }

  return (
    <Card>
      <CardHeader>Set New Password</CardHeader>
      <CardContent>
        <form
          id="reset-password-form"
          onSubmit={form.handleSubmit((data) => handleSubmit(data.password))}
        >
          <Controller
            name="password"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>
                  Password <PasswordRequirementsHover />
                </FieldLabel>
                <Input
                  {...field}
                  type="password"
                  placeholder="Enter your new password"
                />
              </Field>
            )}
          />
          <Controller
            name="confirmPassword"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>Confirm Password</FieldLabel>
                <Input
                  {...field}
                  type="password"
                  placeholder="Confirm your new password"
                />
              </Field>
            )}
          />
          <Button type="submit" disabled={isPending}>
            {isPending ? "Resetting..." : "Reset Password"}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
