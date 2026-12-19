import { Link, useLocation } from 'react-router-dom';
import { Clock, Layers, ArrowLeft } from 'lucide-react';
import { Button } from '../components/ui/Button';

export default function PendingActivationPage() {
  const location = useLocation();
  const state = location.state as {
    email?: string;
    username?: string;
    justRegistered?: boolean;
  } | null;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-xs">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/80">
          <Clock className="h-6 w-6" />
        </div>

        <h1 className="mt-5 text-xl font-semibold tracking-tight text-slate-900">
          {state?.justRegistered ? 'Registration Submitted' : 'Account Pending Activation'}
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
          {state?.email ? (
            <>
              Your account <span className="font-medium text-slate-900">{state.email}</span> is
              waiting for approval.
            </>
          ) : (
            'Your account is currently awaiting approval.'
          )}{' '}
          A Super Administrator must activate your account before you can sign in to Block Pages.
        </p>

        <div className="mt-6 rounded-xl bg-slate-50 p-4 text-left text-xs text-slate-500 border border-slate-100">
          <div className="flex items-center gap-2 font-medium text-slate-700">
            <Layers className="h-3.5 w-3.5 text-indigo-600" />
            <span>What happens next?</span>
          </div>
          <p className="mt-1.5 leading-relaxed">
            Once an administrator activates your account from the User Management dashboard, you
            will be able to sign in immediately using your email and password.
          </p>
        </div>

        <div className="mt-6">
          <Link to="/login" className="block">
            <Button variant="secondary" className="w-full">
              <ArrowLeft className="h-4 w-4" />
              Back to Sign in
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
