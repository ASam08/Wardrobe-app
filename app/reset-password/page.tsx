import Link from "next/link"
import { ResetPasswordForm } from "@/components/reset-password-form"
import { redirect } from "next/navigation"
import { Suspense } from "react"

export default function PasswordResetPage() {
  if (
    process.env.EMAIL_DOMAIN === undefined ||
    process.env.RESEND_API_KEY === undefined
  ) {
    redirect("/login")
  }
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <Link
          href="/"
          className="flex items-center gap-2 self-center font-medium"
        ></Link>
        <Suspense>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </div>
  )
}
