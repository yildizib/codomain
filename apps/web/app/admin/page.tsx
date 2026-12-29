"use client";

import { AdminPage } from "./admin-page";
import { OperatorHealth } from "./operator-health";
import { ScopedRecovery } from "./scoped-recovery";
import { AdminSignIn } from "./sign-in";

export default function AdminStatusPage() {
  return (
    <AdminPage
      section="status"
      signIn={(reload) => <AdminSignIn onSignedIn={reload} />}
    >
      <OperatorHealth />
      <ScopedRecovery />
    </AdminPage>
  );
}
