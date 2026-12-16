package com.shareit;

import com.shareit.util.LocationQueryHelper;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class LocationQueryHelperTest {

    @Test
    void exactPinRemainsStrict() {
        assertEquals(List.of("620001"), LocationQueryHelper.expandSearchTerms("620001"));
        assertEquals(List.of("621211"), LocationQueryHelper.expandSearchTerms(" 621211 "));
    }

    @Test
    void tiruchirappalliDistrictIncludesMusiriAndTownsWithoutNeighboringDistricts() {
        List<String> terms = LocationQueryHelper.expandSearchTerms("Tiruchirappalli");
        assertTrue(terms.contains("tiruchirappalli"));
        assertTrue(terms.contains("trichy"));
        assertTrue(terms.contains("musiri"));
        assertTrue(terms.contains("621211"));
        assertTrue(terms.contains("srirangam"));
        assertTrue(terms.contains("thuraiyur"));
        assertTrue(terms.contains("lalgudi"));
        assertTrue(terms.contains("manapparai"));
        assertTrue(terms.contains("620001"));
        // Must NOT leak neighboring districts (Kulithalai is Karur district, 621 prefix overlaps Perambalur/Ariyalur)
        assertFalse(terms.contains("kulithalai"));
        assertFalse(terms.contains("639104"));
        assertFalse(terms.contains("621"));
    }

    @Test
    void districtSuffixAndParentheticalLabelExpandProperly() {
        List<String> trichyDistrict = LocationQueryHelper.expandSearchTerms("Tiruchirappalli (District)");
        assertTrue(trichyDistrict.contains("musiri"));
        assertFalse(trichyDistrict.contains("district"));

        List<String> bengaluru = LocationQueryHelper.expandSearchTerms("Bengaluru (Bangalore)");
        assertTrue(bengaluru.contains("bengaluru"));
        assertTrue(bengaluru.contains("bangalore"));
    }

    @Test
    void karurIncludesKulithalai() {
        List<String> karurTerms = LocationQueryHelper.expandSearchTerms("Karur");
        assertTrue(karurTerms.contains("karur"));
        assertTrue(karurTerms.contains("kulithalai"));
        assertTrue(karurTerms.contains("639104"));
        assertFalse(karurTerms.contains("musiri"));
    }

    @Test
    void allIndiaAndBlankReturnEmpty() {
        assertTrue(LocationQueryHelper.expandSearchTerms(null).isEmpty());
        assertTrue(LocationQueryHelper.expandSearchTerms("").isEmpty());
        assertTrue(LocationQueryHelper.expandSearchTerms("All").isEmpty());
        assertTrue(LocationQueryHelper.expandSearchTerms("All India").isEmpty());
    }

    @Test
    void unmatchedTownReturnsItselfOnly() {
        assertEquals(List.of("chennai"), LocationQueryHelper.expandSearchTerms("Chennai"));
    }
}
