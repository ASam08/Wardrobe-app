import { GalleryVerticalEnd } from "lucide-react"
import { connection } from "next/server"
import { Suspense } from "react"
import { LoginForm } from "@/components/login-form"

export default async function LoginPage() {
  await connection()
  let emailDisabled = false
  if (!process.env.EMAIL_DOMAIN || !process.env.RESEND_API_KEY) {
    emailDisabled = true
  }
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <a href="#" className="flex items-center gap-2 self-center font-medium">
          <div className="flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <GalleryVerticalEnd className="size-4" />
          </div>
          Wardrobe App
        </a>
        <Suspense fallback={<div className="text-center">Loading...</div>}>
          <LoginForm emailDisabled={emailDisabled} />
        </Suspense>
      </div>
    </div>
  )
}
