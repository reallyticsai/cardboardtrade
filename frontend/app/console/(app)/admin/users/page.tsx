import { revalidatePath } from "next/cache";
import { db } from "@/lib/trade/db";
import { roleLabels, type ConsoleRole } from "@/lib/trade/roles";
import { sectionsFor } from "@/lib/trade/navigation";
import { Notice } from "@/components/console/workspace";
import { requireUser } from "@/lib/trade/auth";
import { readNotice, sealNotice } from "@/lib/trade/notice";
import { redirect } from "next/navigation";
import { recordVersion, saveLegacy } from "@/lib/trade/legacy-actions";
import { PageHead, Panel, Pill, Td, Th, fmtDate } from "@/components/console/ui";

export const metadata = { title: "Users" };

async function addUser(fd: FormData) {
  "use server";
  await requireUser("admin");
  const field = (name: string) => String(fd.get(name) ?? "").trim();
  const name = field("name");
  const error = await saveLegacy("users", {name, email:field("email"), role:field("role"),
    initials:(field("initials") || name.split(" ").map(word => word[0]).join("")).slice(0,3).toUpperCase(),
    password:fd.get("password")});
  revalidatePath("/console/admin/users");
  redirect(`/console/admin/users?${error ? "saveError=" + encodeURIComponent(sealNotice(error)) : "saved=1"}`);
}
async function updateUser(id: number, version: string, fd: FormData) {
  "use server";
  await requireUser("admin");
  const error = await saveLegacy(`users/${id}`,{version,role:fd.get("role"),active:fd.get("active")==="on",
    password:fd.get("password") || null});
  revalidatePath("/console/admin/users");
  redirect(`/console/admin/users?${error ? "saveError=" + encodeURIComponent(sealNotice(error)) : "saved=1"}`);
}

export default async function Users({searchParams}: {searchParams: Promise<{saveError?: string; saved?: string}>}) {
  const me = await requireUser("admin");
  const users = db().prepare("SELECT id, name, email, initials, role, active, created_at, password_hash FROM users ORDER BY role, name").all() as { id: number; name: string; email: string; initials: string; role: string; active: number; created_at: string; password_hash: string }[];
  const {saveError,saved} = await searchParams;
  return (
    <>
      <PageHead title="Users & Roles" sub="Add staff accounts and set what each person can do." />
      {saveError && <Notice tone="bad">{readNotice(saveError)}</Notice>}
      {saved && <Notice tone="good">Account saved.</Notice>}
      <Panel className="mb-5 overflow-x-auto">
        <table className="w-full"><thead><tr><Th>Name</Th><Th>Email</Th><Th>Initials</Th><Th>Role</Th><Th>Active</Th><Th>New password</Th><Th>Since</Th><Th><span className="sr-only">Save</span></Th></tr></thead>
          <tbody>{users.map((u) => {
            const form = `user-${u.id}`;
            return (
              <tr key={u.id}>
                <Td className="font-medium"><span>{u.name}</span>{u.id === me.id && <span className="ml-2"><Pill tone="muted">you</Pill></span>}</Td><Td>{u.email}</Td><Td>{u.initials}</Td>
                <Td><select form={form} name="role" defaultValue={u.role} aria-label={`Role for ${u.name}`} className="field !min-h-9 !w-44 !py-1 text-sm">{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Td>
                <Td><label className="flex min-h-9 items-center gap-2"><input form={form} type="checkbox" name="active" defaultChecked={!!u.active} className="size-4 accent-accent" aria-label="Active" />Active</label></Td>
                <Td><input form={form} name="password" type="password" placeholder="leave blank" minLength={12} maxLength={128} aria-label={`New password for ${u.name}`} className="field !min-h-9 !w-40 !py-1 text-sm" /></Td>
                <Td className="text-stone">{fmtDate(u.created_at)}</Td>
                <Td>
                  <form id={form} action={updateUser.bind(null,u.id,recordVersion([u.role,u.active,u.password_hash]))}>
                    <input type="hidden" name="id" value={u.id} />
                    <button className="btn btn-line !h-9 text-sm">Save</button>
                  </form>
                </Td>
              </tr>);
          })}</tbody></table>
      </Panel>
      <Panel className="mb-5 p-5">
        <h2 className="font-medium">Add a user</h2>
        <form action={addUser} className="mt-3 grid items-end gap-4 md:grid-cols-6">
          <label className="md:col-span-2"><span className="field-label">Full name</span><input name="name" required placeholder="Full name" className="field" /></label>
          <label className="md:col-span-2"><span className="field-label">Email</span><input name="email" type="email" required placeholder="Email" className="field" /></label>
          <label><span className="field-label">Initials (optional)</span><input name="initials" placeholder="Initials" className="field" /></label>
          <label><span className="field-label">Role</span><select name="role" className="field">{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="md:col-span-2"><span className="field-label">Password</span><input name="password" type="password" required minLength={12} maxLength={128} placeholder="Password (12+ characters)" className="field" /></label>
          <button className="btn btn-ink md:col-span-1">Add user</button>
        </form>
      </Panel>
      <Panel className="p-5">
        <h2 className="font-medium">What each role can open</h2>
        <p className="mt-1 text-sm text-stone">These are the menu items each role sees. Every page still checks access itself.</p>
        <div className="mt-4 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {(Object.keys(roleLabels) as ConsoleRole[]).map((role) => (
            <section key={role} aria-label={`${roleLabels[role]} menu`}>
              <h3 className="border-b border-line pb-2 text-sm font-medium">{roleLabels[role]}</h3>
              <dl className="mt-2 grid gap-2 text-[13px]">
                {sectionsFor(role).map((section) => <div key={section.id}><dt className="font-medium">{section.label}</dt><dd className="text-stone">{section.tabs.map((tab) => tab.label).join(", ")}</dd></div>)}
              </dl>
            </section>
          ))}
        </div>
      </Panel>
    </>
  );
}
