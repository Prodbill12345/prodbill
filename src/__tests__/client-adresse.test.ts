import { missingClientAddressFields } from "../lib/client-adresse";

describe("missingClientAddressFields", () => {
  test("adresse complète → rien", () => {
    expect(missingClientAddressFields({ address: "30 bd Victor Hugo", postalCode: "92110", city: "Clichy" })).toEqual([]);
  });
  test("client sans adresse (cas GRINTA) → les trois champs", () => {
    expect(missingClientAddressFields({ address: "", postalCode: "", city: "" })).toEqual(["rue", "code postal", "ville"]);
  });
  test("espaces et null comptent comme vides", () => {
    expect(missingClientAddressFields({ address: "  ", postalCode: null, city: "Paris" })).toEqual(["rue", "code postal"]);
  });
});
