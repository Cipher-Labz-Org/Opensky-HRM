using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using OpenSkyHRM.Persistence;

#nullable disable

namespace OpenSkyHRM.Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261126150000_AddUserPushTokens")]
public partial class AddUserPushTokens : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            CREATE TABLE IF NOT EXISTS "UserPushTokens" (
                "Id" uuid NOT NULL,
                "UserId" uuid NOT NULL,
                "Token" character varying(256) NOT NULL,
                "Platform" character varying(32) NOT NULL,
                "DeviceName" character varying(160) NULL,
                "LastSeenAt" timestamp without time zone NOT NULL,
                "IsActive" boolean NOT NULL DEFAULT TRUE,
                "CreatedAt" timestamp without time zone NOT NULL,
                "UpdatedAt" timestamp without time zone NULL,
                "IsDeleted" boolean NOT NULL DEFAULT FALSE,
                CONSTRAINT "PK_UserPushTokens" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_UserPushTokens_Users_UserId" FOREIGN KEY ("UserId")
                    REFERENCES "Users" ("Id") ON DELETE CASCADE
            );

            CREATE UNIQUE INDEX IF NOT EXISTS "IX_UserPushTokens_Token"
                ON "UserPushTokens" ("Token");

            CREATE INDEX IF NOT EXISTS "IX_UserPushTokens_UserId_IsActive"
                ON "UserPushTokens" ("UserId", "IsActive");
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            DROP TABLE IF EXISTS "UserPushTokens";
            """);
    }
}
