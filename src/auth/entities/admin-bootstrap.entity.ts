import { Column, Entity, PrimaryColumn } from "typeorm";

@Entity("admin_bootstrap")
export class AdminBootstrap {
  @PrimaryColumn({ type: "tinyint" })
  id: number;

  @Column({ type: "timestamp", nullable: true })
  usedAt: Date | null;
}
