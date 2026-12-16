export const router = {
  push: jest.fn(),
  replace: jest.fn(),
  refresh: jest.fn(),
  back: jest.fn(),
  forward: jest.fn(),
  prefetch: jest.fn(),
}

export const navigationMock = () => ({
  useRouter: () => router,
  usePathname: jest.fn(() => "/"),
  useSearchParams: jest.fn(() => new URLSearchParams()),
  redirect: jest.fn(),
  notFound: jest.fn(),
})

export const authClientMock = {
  updateUser: jest.fn(),
  changeEmail: jest.fn(),
  changePassword: jest.fn(),
  requestPasswordReset: jest.fn(),
  signOut: jest.fn(),
  signIn: { email: jest.fn() },
  signUp: { email: jest.fn() },
  useSession: jest.fn(),
  admin: {
    banUser: jest.fn(),
    listUsers: jest.fn(),
    removeUser: jest.fn(),
    setRole: jest.fn(),
    unbanUser: jest.fn(),
    updateUser: jest.fn(),
  },
}

export const authClientModule = () => ({
  authClient: authClientMock,
  signIn: authClientMock.signIn,
  signOut: authClientMock.signOut,
  useSession: authClientMock.useSession,
})
