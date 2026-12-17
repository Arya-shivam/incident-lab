package catalog_test

import (
	"os"
	"strings"
	"testing"

	"incidentlab/desktop/internal/catalog"
)

func packagedService(t *testing.T) *catalog.CatalogService {
	t.Helper()
	data, err := os.ReadFile("../../assets/catalog.json")
	if err != nil {
		t.Fatal(err)
	}
	service, err := catalog.Load(data)
	if err != nil {
		t.Fatal(err)
	}
	return service
}

func TestPackagedCatalogProvidesLearnerCardsAndVariants(t *testing.T) {
	view := packagedService(t).List()
	for _, card := range view.Domains {
		if card.ID == "normalize-intervals" {
			languages := make([]string, 0, len(card.Variants))
			for _, variant := range card.Variants {
				languages = append(languages, variant.Language)
			}
			if strings.Join(languages, ",") != "JavaScript,Go,Python" {
				t.Fatalf("unexpected offered languages: %v", languages)
			}
			if card.Title != "Merge overlapping bookings" {
				t.Fatalf("unexpected exercise title: %s", card.Title)
			}
			return
		}
	}
	t.Fatal("packaged catalog does not contain the multi-language exercise")
}

func TestBriefLookupWorksWithoutRuntimeServices(t *testing.T) {
	service := packagedService(t)
	brief, err := service.GetBrief("checkout-timeout")
	if err != nil {
		t.Fatal(err)
	}
	if brief.Title != "Checkout is timing out after tonight's release" || len(brief.Objectives) == 0 {
		t.Fatalf("unexpected learner brief: %+v", brief)
	}
	if _, err := service.GetBrief("../solution"); err == nil {
		t.Fatal("unknown exercise lookup succeeded")
	}
	for _, card := range service.List().Domains {
		if _, err := service.GetBrief(card.ID); err != nil {
			t.Fatalf("catalog card has no brief: %s", card.ID)
		}
	}
}

func TestPackagedCatalogRejectsPrivateFields(t *testing.T) {
	_, err := catalog.Load([]byte(`{"catalog":{"domains":[],"incidents":[]},"briefs":[],"explanation":"private solution"}`))
	if err == nil {
		t.Fatal("private solution field was accepted in the public package")
	}
}
