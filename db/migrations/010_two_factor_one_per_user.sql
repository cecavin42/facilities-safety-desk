-- database-102: one authenticator row per account. Better Auth's enable looks a
-- row up by "userId" and inserts when none is found, with no lock, so two
-- enable calls at once could leave two rows (two secrets) for one account.
-- Keep one row per account (a verified one first, then the latest written),
-- make "userId" unique, and drop the index on the encrypted secret, which no
-- query reads. MFA is switched off today, so the table is normally empty.
delete from "twoFactor" t
using (
  select ctid, row_number() over (
    partition by "userId"
    order by coalesce("verified", false) desc, ctid desc
  ) as n
  from "twoFactor"
) ranked
where t.ctid = ranked.ctid and ranked.n > 1;

create unique index if not exists "twoFactor_userId_key" on "twoFactor" ("userId");

drop index if exists "twoFactor_userId_idx";

drop index if exists "twoFactor_secret_idx";
