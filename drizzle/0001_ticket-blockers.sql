CREATE TABLE "ticket_blockers" (
	"ticket_id" uuid NOT NULL,
	"blocker_id" uuid NOT NULL,
	CONSTRAINT "ticket_blockers_pkey" PRIMARY KEY("ticket_id","blocker_id"),
	CONSTRAINT "ticket_blockers_not_self" CHECK ("ticket_blockers"."ticket_id" <> "ticket_blockers"."blocker_id")
);
--> statement-breakpoint
ALTER TABLE "ticket_blockers" ADD CONSTRAINT "ticket_blockers_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_blockers" ADD CONSTRAINT "ticket_blockers_blocker_id_tickets_id_fk" FOREIGN KEY ("blocker_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ticket_blockers_blocker_id_idx" ON "ticket_blockers" USING btree ("blocker_id");