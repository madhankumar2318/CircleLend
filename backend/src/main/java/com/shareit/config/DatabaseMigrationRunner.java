package com.shareit.config;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component("databaseMigrationRunner")
@RequiredArgsConstructor
@Slf4j
public class DatabaseMigrationRunner implements CommandLineRunner {

    private final JdbcTemplate jdbcTemplate;

    @PostConstruct
    public void init() {
        migrate();
    }

    @Override
    public void run(String... args) {
        migrate();
    }

    public synchronized void migrate() {
        try {
            log.info("Running schema migration checks...");

            // 1. Users table migrations (ensure all columns exist and active defaults to true)
            try {
                jdbcTemplate.execute("ALTER TABLE users DROP COLUMN IF EXISTS state;");
                jdbcTemplate.execute("ALTER TABLE users DROP COLUMN IF EXISTS district;");
                jdbcTemplate.execute("ALTER TABLE users DROP COLUMN IF EXISTS city;");
                jdbcTemplate.execute("ALTER TABLE users DROP COLUMN IF EXISTS pincode;");
                jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(50);");
                try {
                    jdbcTemplate.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users (phone) WHERE phone IS NOT NULL;");
                } catch (Exception ignored) {}
                jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS neighborhood VARCHAR(150);");
                jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS bio VARCHAR(1000);");
                jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(500);");
                jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(50) DEFAULT 'USER';");
                jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT TRUE;");
                jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS hide_phone_number BOOLEAN DEFAULT FALSE;");
                jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;");
                jdbcTemplate.execute("UPDATE users SET active = TRUE WHERE active IS NULL;");
                jdbcTemplate.execute("UPDATE users SET hide_phone_number = FALSE WHERE hide_phone_number IS NULL;");
                jdbcTemplate.execute("UPDATE users SET role = 'USER' WHERE role IS NULL;");
                log.info("Users table schema verified successfully (active=true, role, profile fields).");
            } catch (Exception e) {
                log.warn("Notice during users migration: {}", e.getMessage());
            }

            // 2. Items table migrations
            try {
                jdbcTemplate.execute("ALTER TABLE items ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;");
                jdbcTemplate.execute("ALTER TABLE items ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;");
                jdbcTemplate.execute("ALTER TABLE items ADD COLUMN IF NOT EXISTS daily_rate DOUBLE PRECISION DEFAULT 0.0;");
                jdbcTemplate.execute("ALTER TABLE items ADD COLUMN IF NOT EXISTS security_deposit DOUBLE PRECISION DEFAULT 0.0;");
                jdbcTemplate.execute("ALTER TABLE items ADD COLUMN IF NOT EXISTS pincode VARCHAR(6);");
                jdbcTemplate.execute("ALTER TABLE items ADD COLUMN IF NOT EXISTS state VARCHAR(120);");
                jdbcTemplate.execute("ALTER TABLE items ADD COLUMN IF NOT EXISTS district VARCHAR(120);");
                jdbcTemplate.execute("ALTER TABLE items ADD COLUMN IF NOT EXISTS town VARCHAR(120);");
                jdbcTemplate.execute("UPDATE items SET daily_rate = 0.0 WHERE daily_rate IS NULL;");
                jdbcTemplate.execute("UPDATE items SET security_deposit = 0.0 WHERE security_deposit IS NULL;");
                // Repair coordinates for any items where location is in Musiri or PIN 621211 to exact Musiri town coordinates
                jdbcTemplate.execute("UPDATE items SET latitude = 10.9387, longitude = 78.4418 WHERE LOWER(location) LIKE '%musiri%' OR location LIKE '%621211%';");
                jdbcTemplate.execute("UPDATE items SET latitude = 10.7905, longitude = 78.7047 WHERE (LOWER(location) LIKE '%tiruchirappalli%' OR LOWER(location) LIKE '%trichy%') AND LOWER(location) NOT LIKE '%musiri%' AND (latitude > 12.0 OR latitude IS NULL);");
                try {
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_item_district ON items (district);");
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_item_district_lower ON items (LOWER(district));");
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_item_pincode ON items (pincode);");
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_item_town ON items (town);");
                } catch (Exception ignored) {}
                backfillStructuredLocations("items");
                log.info("Items table schema verified successfully (daily_rate, security_deposit, coordinates, structured location).");
            } catch (Exception e) {
                log.warn("Notice during items migration: {}", e.getMessage());
            }

            // 2b. Item Wishlists table structured location columns & backfill
            try {
                jdbcTemplate.execute("ALTER TABLE item_wishlists ADD COLUMN IF NOT EXISTS pincode VARCHAR(6);");
                jdbcTemplate.execute("ALTER TABLE item_wishlists ADD COLUMN IF NOT EXISTS state VARCHAR(120);");
                jdbcTemplate.execute("ALTER TABLE item_wishlists ADD COLUMN IF NOT EXISTS district VARCHAR(120);");
                jdbcTemplate.execute("ALTER TABLE item_wishlists ADD COLUMN IF NOT EXISTS town VARCHAR(120);");
                try {
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_wishlist_district ON item_wishlists (district);");
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_wishlist_district_lower ON item_wishlists (LOWER(district));");
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_wishlist_pincode ON item_wishlists (pincode);");
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_wishlist_town ON item_wishlists (town);");
                } catch (Exception ignored) {}
                backfillStructuredLocations("item_wishlists");
                log.info("Item wishlists table schema verified successfully (structured location).");
            } catch (Exception e) {
                log.warn("Notice during item_wishlists migration: {}", e.getMessage());
            }

            // 3. Borrow Requests table migrations
            try {
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS pickup_otp VARCHAR(10);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_otp VARCHAR(10);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS handover_at TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS returned_at TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS pickup_photo_url VARCHAR(500);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS pickup_condition_note VARCHAR(500);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_photo_url VARCHAR(500);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_condition_note VARCHAR(500);");

                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS extension_proposed_end_date DATE;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS extension_status VARCHAR(50);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS extension_reason VARCHAR(500);");

                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS pickup_attempts INTEGER DEFAULT 0;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS pickup_lockout_until TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_attempts INTEGER DEFAULT 0;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_lockout_until TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS last_reminder_sent_at TIMESTAMP;");

                // Contactless Porch & Security Guard Drop-off/Collection
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS dropoff_status VARCHAR(30);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS dropoff_location VARCHAR(255);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS dropoff_passcode VARCHAR(20);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS dropoff_photo_url VARCHAR(500);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS dropoff_note VARCHAR(500);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS dropped_off_at TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS collected_at TIMESTAMP;");

                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_dropoff_status VARCHAR(30);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_dropoff_location VARCHAR(255);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_dropoff_passcode VARCHAR(20);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_dropoff_photo_url VARCHAR(500);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_dropoff_note VARCHAR(500);");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_dropped_off_at TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS return_collected_at TIMESTAMP;");

                // Rental pricing, caution deposit and net refund settlement
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS daily_rate DOUBLE PRECISION DEFAULT 0.0;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS security_deposit DOUBLE PRECISION DEFAULT 0.0;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS total_days INTEGER DEFAULT 1;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS total_rental_fee DOUBLE PRECISION DEFAULT 0.0;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS refund_amount DOUBLE PRECISION DEFAULT 0.0;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS payment_status VARCHAR(30) DEFAULT 'FREE';");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS advance_paid_at TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE borrow_requests ADD COLUMN IF NOT EXISTS refund_settled_at TIMESTAMP;");

                log.info("Borrow requests schema verified successfully.");
            } catch (Exception e) {
                log.warn("Notice during borrow_requests migration: {}", e.getMessage());
            }

            // 4. Refresh Tokens table migration (critical for authentication & session rotation)
            try {
                jdbcTemplate.execute(
                    "CREATE TABLE IF NOT EXISTS refresh_tokens (" +
                    "  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY," +
                    "  token VARCHAR(128) NOT NULL UNIQUE," +
                    "  user_id BIGINT NOT NULL," +
                    "  expiry_date TIMESTAMP NOT NULL," +
                    "  revoked BOOLEAN NOT NULL DEFAULT FALSE," +
                    "  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP" +
                    ");"
                );
                try {
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_refresh_token_token ON refresh_tokens(token);");
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_refresh_token_user_id ON refresh_tokens(user_id);");
                } catch (Exception ignored) {
                    // Index already exists or handled by DB
                }
                log.info("Refresh tokens table schema verified successfully.");
            } catch (Exception e) {
                log.warn("Notice during refresh_tokens migration: {}", e.getMessage());
            }

            // 5. Stored files table migration (for permanent image storage in PostgreSQL)
            try {
                jdbcTemplate.execute(
                    "CREATE TABLE IF NOT EXISTS stored_files (" +
                    "  id VARCHAR(150) PRIMARY KEY," +
                    "  original_name VARCHAR(255)," +
                    "  content_type VARCHAR(100)," +
                    "  data BYTEA," +
                    "  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP" +
                    ");"
                );
                log.info("Stored files table schema verified successfully.");
            } catch (Exception e) {
                log.warn("Notice during stored_files migration: {}", e.getMessage());
            }

            // 6. Wishlist Offer Messages (In-App Privacy-Protected Messaging)
            try {
                jdbcTemplate.execute(
                    "CREATE TABLE IF NOT EXISTS wishlist_offer_messages (" +
                    "  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY," +
                    "  offer_id BIGINT NOT NULL," +
                    "  sender_id BIGINT NOT NULL," +
                    "  content VARCHAR(2000) NOT NULL," +
                    "  edited BOOLEAN NOT NULL DEFAULT FALSE," +
                    "  edited_at TIMESTAMP," +
                    "  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP" +
                    ");"
                );
                jdbcTemplate.execute("ALTER TABLE wishlist_offer_messages ADD COLUMN IF NOT EXISTS edited BOOLEAN DEFAULT FALSE;");
                jdbcTemplate.execute("ALTER TABLE wishlist_offer_messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE wishlist_offer_messages ADD COLUMN IF NOT EXISTS deleted_for_everyone BOOLEAN DEFAULT FALSE;");
                jdbcTemplate.execute("ALTER TABLE wishlist_offer_messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE wishlist_offer_messages ADD COLUMN IF NOT EXISTS deleted_by_sender BOOLEAN DEFAULT FALSE;");
                jdbcTemplate.execute("ALTER TABLE wishlist_offer_messages ADD COLUMN IF NOT EXISTS deleted_by_recipient BOOLEAN DEFAULT FALSE;");
                jdbcTemplate.execute("ALTER TABLE wishlist_offer_messages ADD COLUMN IF NOT EXISTS sent_epoch_ms BIGINT;");
                jdbcTemplate.execute("UPDATE wishlist_offer_messages SET edited = FALSE WHERE edited IS NULL;");
                jdbcTemplate.execute("UPDATE wishlist_offer_messages SET deleted_for_everyone = FALSE WHERE deleted_for_everyone IS NULL;");
                jdbcTemplate.execute("UPDATE wishlist_offer_messages SET deleted_by_sender = FALSE WHERE deleted_by_sender IS NULL;");
                jdbcTemplate.execute("UPDATE wishlist_offer_messages SET deleted_by_recipient = FALSE WHERE deleted_by_recipient IS NULL;");
                try {
                    jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_wishlist_offer_messages_offer_id ON wishlist_offer_messages(offer_id);");
                } catch (Exception ignored) {}
                log.info("Wishlist offer messages table schema verified successfully.");
            } catch (Exception e) {
                log.warn("Notice during wishlist_offer_messages migration: {}", e.getMessage());
            }

            // 6b. Wishlist Offers metadata (offer status & linked Share-It listing)
            try {
                jdbcTemplate.execute("ALTER TABLE wishlist_offers ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'ACTIVE';");
                jdbcTemplate.execute("ALTER TABLE wishlist_offers ADD COLUMN IF NOT EXISTS linked_item_id BIGINT;");
                jdbcTemplate.execute("UPDATE wishlist_offers SET status = 'ACTIVE' WHERE status IS NULL;");
                log.info("Wishlist offers table schema verified successfully.");
            } catch (Exception e) {
                log.warn("Notice during wishlist_offers migration: {}", e.getMessage());
            }

            // 7. Borrow Request Messages (edit/delete metadata columns)
            try {
                jdbcTemplate.execute("ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited BOOLEAN DEFAULT FALSE;");
                jdbcTemplate.execute("ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_for_everyone BOOLEAN DEFAULT FALSE;");
                jdbcTemplate.execute("ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;");
                jdbcTemplate.execute("ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_by_sender BOOLEAN DEFAULT FALSE;");
                jdbcTemplate.execute("ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_by_recipient BOOLEAN DEFAULT FALSE;");
                jdbcTemplate.execute("ALTER TABLE messages ADD COLUMN IF NOT EXISTS sent_epoch_ms BIGINT;");
                jdbcTemplate.execute("UPDATE messages SET edited = FALSE WHERE edited IS NULL;");
                jdbcTemplate.execute("UPDATE messages SET deleted_for_everyone = FALSE WHERE deleted_for_everyone IS NULL;");
                jdbcTemplate.execute("UPDATE messages SET deleted_by_sender = FALSE WHERE deleted_by_sender IS NULL;");
                jdbcTemplate.execute("UPDATE messages SET deleted_by_recipient = FALSE WHERE deleted_by_recipient IS NULL;");
                log.info("Messages table schema verified successfully (edit/delete metadata).");
            } catch (Exception e) {
                log.warn("Notice during messages migration: {}", e.getMessage());
            }

            log.info("All database migration checks completed successfully.");
        } catch (Exception e) {
            log.warn("Migration warning: {}", e.getMessage());
        }
    }

    private void backfillStructuredLocations(String tableName) {
        if (!"items".equals(tableName) && !"item_wishlists".equals(tableName)) {
            return;
        }
        String selectSql = "SELECT id, location, pincode, state, district, town FROM " + tableName +
                " WHERE location IS NOT NULL AND (district IS NULL OR district = '' OR pincode IS NULL OR pincode = '' OR state IS NULL OR state = '' OR town IS NULL OR town = '')";
        java.util.List<java.util.Map<String, Object>> rows = jdbcTemplate.queryForList(selectSql);
        int updatedCount = 0;
        for (java.util.Map<String, Object> row : rows) {
            Long id = ((Number) row.get("id")).longValue();
            String location = (String) row.get("location");
            String existingPin = (String) row.get("pincode");
            String existingState = (String) row.get("state");
            String existingDistrict = (String) row.get("district");
            String existingTown = (String) row.get("town");

            com.shareit.util.LocationQueryHelper.ParsedLocation parsed =
                    com.shareit.util.LocationQueryHelper.parseLegacyLocation(location);

            String nextPin = isBlank(existingPin) ? parsed.pincode() : existingPin;
            String nextState = isBlank(existingState) ? parsed.state() : existingState;
            String nextDistrict = isBlank(existingDistrict)
                    ? parsed.district()
                    : com.shareit.util.LocationQueryHelper.normalizeDistrict(existingDistrict);
            String nextTown = isBlank(existingTown) ? parsed.town() : existingTown;

            boolean changed = !java.util.Objects.equals(existingPin, nextPin)
                    || !java.util.Objects.equals(existingState, nextState)
                    || !java.util.Objects.equals(existingDistrict, nextDistrict)
                    || !java.util.Objects.equals(existingTown, nextTown);

            if (changed) {
                jdbcTemplate.update(
                        "UPDATE " + tableName + " SET pincode = ?, state = ?, district = ?, town = ? WHERE id = ?",
                        nextPin, nextState, nextDistrict, nextTown, id
                );
                updatedCount++;
            }
        }
        if (updatedCount > 0) {
            log.info("Backfilled structured location fields on {} row(s) in {}.", updatedCount, tableName);
        }
    }

    private boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }
}
