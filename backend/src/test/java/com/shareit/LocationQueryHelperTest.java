package com.shareit;

import com.shareit.util.LocationQueryHelper;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class LocationQueryHelperTest {

    @Test
    void exactPinRemainsStrict() {
        assertTrue(LocationQueryHelper.isExactPincode("620001"));
        assertTrue(LocationQueryHelper.isExactPincode(" 621211 "));
        assertFalse(LocationQueryHelper.isExactPincode("Tiruchirappalli"));
        assertFalse(LocationQueryHelper.isExactPincode("621"));
        assertEquals(List.of("620001"), LocationQueryHelper.expandSearchTerms("620001"));
        assertEquals(List.of("621211"), LocationQueryHelper.expandSearchTerms(" 621211 "));
    }

    @Test
    void districtAliasesHaveNoHardcodedConstituentTownsOrPins() {
        List<String> trichyTerms = LocationQueryHelper.expandSearchTerms("Tiruchirappalli (District)");
        assertTrue(trichyTerms.contains("tiruchirappalli"));
        assertTrue(trichyTerms.contains("trichy"));
        assertFalse(trichyTerms.contains("district"));
        assertFalse(trichyTerms.contains("musiri"));
        assertFalse(trichyTerms.contains("621211"));
        assertFalse(trichyTerms.contains("621"));

        List<String> karurTerms = LocationQueryHelper.expandSearchTerms("Karur");
        assertEquals(List.of("karur"), karurTerms);
    }

    @Test
    void cityRenameAliasesAndParentheticalLabelsWork() {
        List<String> bengaluru = LocationQueryHelper.expandSearchTerms("Bengaluru (Bangalore)");
        assertTrue(bengaluru.contains("bengaluru"));
        assertTrue(bengaluru.contains("bangalore"));

        List<String> vadodara = LocationQueryHelper.expandSearchTerms("Vadodara (Baroda)");
        assertTrue(vadodara.contains("vadodara"));
        assertTrue(vadodara.contains("baroda"));

        List<String> prayagraj = LocationQueryHelper.expandSearchTerms("Allahabad");
        assertTrue(prayagraj.contains("prayagraj"));
        assertTrue(prayagraj.contains("allahabad"));
    }

    @Test
    void normalizeDistrictAndPincodeStripLabelsSafely() {
        assertEquals("Tiruchirappalli", LocationQueryHelper.normalizeDistrict("Tiruchirappalli (District)"));
        assertEquals("Bengaluru", LocationQueryHelper.normalizeDistrict("Bengaluru (Bangalore)"));
        assertEquals("Karur", LocationQueryHelper.normalizeDistrict("  Karur district  "));
        assertNull(LocationQueryHelper.normalizeDistrict("   "));

        assertEquals("621211", LocationQueryHelper.normalizePincode("621211"));
        assertEquals("621211", LocationQueryHelper.normalizePincode(" 621 211 "));
        assertNull(LocationQueryHelper.normalizePincode("012345"));
        assertNull(LocationQueryHelper.normalizePincode("62121"));
    }

    @Test
    void parseLegacyLocationExtractsExactStructuredFields() {
        LocationQueryHelper.ParsedLocation shortFormat =
                LocationQueryHelper.parseLegacyLocation("Musiri, Tiruchirappalli, Tamil Nadu, (621211)");
        assertEquals("Musiri", shortFormat.town());
        assertEquals("Tiruchirappalli", shortFormat.district());
        assertEquals("Tamil Nadu", shortFormat.state());
        assertEquals("621211", shortFormat.pincode());

        LocationQueryHelper.ParsedLocation longFormat =
                LocationQueryHelper.parseLegacyLocation("45/2, Salem main road, Old bus stand sar, Musiri, Tiruchirappalli, Tamil Nadu, (621211)");
        assertEquals("Musiri", longFormat.town());
        assertEquals("Tiruchirappalli", longFormat.district());
        assertEquals("Tamil Nadu", longFormat.state());
        assertEquals("621211", longFormat.pincode());

        LocationQueryHelper.ParsedLocation twoPart =
                LocationQueryHelper.parseLegacyLocation("Madurai, Tamil Nadu");
        assertNull(twoPart.town());
        assertEquals("Madurai", twoPart.district());
        assertEquals("Tamil Nadu", twoPart.state());
        assertNull(twoPart.pincode());

        LocationQueryHelper.ParsedLocation fallback =
                LocationQueryHelper.parseLegacyLocation("Local Community");
        assertNull(fallback.town());
        assertNull(fallback.district());
        assertNull(fallback.state());
        assertNull(fallback.pincode());
    }

    @Test
    void allIndiaAndBlankReturnEmpty() {
        assertTrue(LocationQueryHelper.expandSearchTerms(null).isEmpty());
        assertTrue(LocationQueryHelper.expandSearchTerms("").isEmpty());
        assertTrue(LocationQueryHelper.expandSearchTerms("All").isEmpty());
        assertTrue(LocationQueryHelper.expandSearchTerms("All India").isEmpty());
    }
}
