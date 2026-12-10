using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using OpenSkyHRM.Persistence;

#nullable disable

namespace OpenSkyHRM.Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261210120000_AddMobileKeepSignedInSetting")]
public partial class AddMobileKeepSignedInSetting : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            INSERT INTO "SystemSettings" ("Key", "Value", "Description")
            SELECT 'MobileApp_KeepSignedIn', 'true',
                   'When true, the mobile app signs in once and stays open until the 1st of the next month. When false, it asks for username and password every time it opens.'
            WHERE NOT EXISTS (SELECT 1 FROM "SystemSettings" WHERE "Key" = 'MobileApp_KeepSignedIn');
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            DELETE FROM "SystemSettings" WHERE "Key" = 'MobileApp_KeepSignedIn';
            """);
    }
}
