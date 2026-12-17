package catalog

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
)

type Variant struct {
	Language string `json:"language"`
	Runtime  string `json:"runtime"`
}

type DomainCard struct {
	ID             string    `json:"id"`
	Title          string    `json:"title"`
	Duration       string    `json:"duration"`
	Domain         string    `json:"domain"`
	Language       string    `json:"language"`
	Summary        string    `json:"summary"`
	Difficulty     string    `json:"difficulty"`
	Stack          []string  `json:"stack"`
	Variants       []Variant `json:"variants"`
	RequiresDocker bool      `json:"requiresDocker"`
}

type IncidentCard struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Duration string `json:"duration"`
	Alert    string `json:"alert"`
	Impact   string `json:"impact"`
	Severity string `json:"severity"`
}

type Catalog struct {
	Domains   []DomainCard   `json:"domains"`
	Incidents []IncidentCard `json:"incidents"`
}

type Brief struct {
	ID           string                       `json:"id"`
	Title        string                       `json:"title"`
	Scenario     string                       `json:"scenario"`
	Brief        string                       `json:"brief"`
	Objectives   []string                     `json:"objectives"`
	Reproduction []string                     `json:"reproduction"`
	Hints        []string                     `json:"hints"`
	Starter      map[string]map[string]string `json:"starter"`
	PrivateFiles map[string]string            `json:"checkFiles"`
}

type bundle struct {
	Catalog Catalog `json:"catalog"`
	Briefs  []Brief `json:"briefs"`
}

type CatalogService struct {
	catalog Catalog
	briefs  map[string]Brief
}

func Load(data []byte) (*CatalogService, error) {
	var content bundle
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&content); err != nil {
		return nil, fmt.Errorf("read packaged catalog: %w", err)
	}
	service := &CatalogService{catalog: content.Catalog, briefs: make(map[string]Brief)}
	for _, brief := range content.Briefs {
		if brief.ID == "" || brief.Title == "" {
			return nil, errors.New("packaged brief has no identity")
		}
		if _, exists := service.briefs[brief.ID]; exists {
			return nil, fmt.Errorf("duplicate packaged brief: %s", brief.ID)
		}
		service.briefs[brief.ID] = brief
	}
	return service, nil
}

func (service *CatalogService) List() Catalog {
	return service.catalog
}

func (service *CatalogService) GetBrief(id string) (Brief, error) {
	brief, exists := service.briefs[id]
	if !exists {
		return Brief{}, errors.New("exercise not found")
	}
	return brief, nil
}
