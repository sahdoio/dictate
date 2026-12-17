import { Table, type MigrationInterface, type QueryRunner } from 'typeorm';

export class CreateUsers1797523200000 implements MigrationInterface {
  name = 'CreateUsers1797523200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'users',
        columns: [
          { name: 'id', type: 'varchar', length: '36', isPrimary: true },
          { name: 'email', type: 'varchar', length: '255', isUnique: true },
          { name: 'name', type: 'varchar', length: '120' },
          { name: 'password_hash', type: 'varchar', length: '255' },
          { name: 'created_at', type: 'datetime', default: "(datetime('now'))" },
          { name: 'updated_at', type: 'datetime', default: "(datetime('now'))" },
        ],
      }),
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('users');
  }
}
