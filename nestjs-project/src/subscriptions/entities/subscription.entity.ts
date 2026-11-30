import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('subscriptions')
@Index(['subscriberUserId', 'channelId'], { unique: true })
export class Subscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  subscriberUserId: string;

  @Column({ type: 'uuid' })
  channelId: string;

  @CreateDateColumn()
  created_at: Date;
}
