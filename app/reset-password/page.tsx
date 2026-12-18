import Link from "next/link"
import { ResetPasswordForm } from "@/components/reset-password-form"
import { redirect } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

export default async function PasswordResetPage() {
  await connection()
  if (!process.env.EMAIL_DOMAIN || !process.env.RESEND_API_KEY) {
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
